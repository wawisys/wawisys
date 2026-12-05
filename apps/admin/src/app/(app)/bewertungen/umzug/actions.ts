"use server";

import { readFile, rm } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deleteJob, getJob, queueJob, withTenant, type ImportProblem } from "@wawisys/db";
import {
  missingReviewColumn,
  REVIEW_IMPORT_FIELDS,
  type ReviewImportField,
  type ReviewImportMapping,
} from "@wawisys/import";
import { resolveInside } from "@wawisys/media";
import { db } from "@/lib/db";
import {
  planReviewImport,
  REVIEW_IMPORT,
  type ReviewImportPayload,
} from "@/lib/jobs/review-import";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

const mappingSchema = z.partialRecord(
  z.enum(Object.keys(REVIEW_IMPORT_FIELDS) as [ReviewImportField, ...ReviewImportField[]]),
  z.number().int().min(0).max(500),
);

const importedFromSchema = z
  .string()
  .trim()
  .min(1, "Bitte angeben, woher die Bewertungen stammen.")
  .max(40, "Herkunft: höchstens 40 Zeichen.");

async function loadDraft(jobId: string) {
  const { tenant } = await requirePermission("reviews:write");
  const id = z.uuid().parse(jobId);
  const job = await withTenant(db, tenant.tenantId, (tx) => getJob(tx, id));
  if (!job || job.type !== REVIEW_IMPORT) throw new Error("Import nicht gefunden.");
  return { tenant, job, payload: job.payload as unknown as ReviewImportPayload };
}

export interface ReviewPreview {
  /** Bewertungen in der Datei (ohne gelöschte und unlesbare) */
  found: number;
  toCreate: number;
  existing: number;
  photos: number;
  skipped: number;
  unmatchedCount: number;
  /** Artikel, die es hier nicht gibt – die ersten 50 */
  unmatched: { key: string; count: number }[];
  problemCount: number;
  problems: ImportProblem[];
}

/** Probelauf: Datei mit der Zuordnung prüfen und zählen – es wird nichts gespeichert */
export async function previewReviewImportAction(
  jobId: string,
  mapping: ReviewImportMapping,
): Promise<ReviewPreview | { error: string }> {
  const { tenant, payload } = await loadDraft(jobId);
  const parsed = mappingSchema.safeParse(mapping);
  if (!parsed.success) return { error: "Ungültige Zuordnung." };
  const missing = missingReviewColumn(parsed.data);
  if (missing) return { error: missing };
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (!path) return { error: "Datei nicht gefunden." };
  const buffer = await readFile(path);
  const plan = await withTenant(db, tenant.tenantId, (tx) =>
    planReviewImport(tx, buffer, payload, parsed.data),
  );
  let toCreate = 0;
  let existing = 0;
  let photos = 0;
  plan.items.forEach((item, i) => {
    if (!plan.productIds[i]) return;
    if (plan.existing.has(item.ref)) existing++;
    else {
      toCreate++;
      photos += item.pictures.length;
    }
  });
  return {
    found: plan.items.length,
    toCreate,
    existing,
    photos,
    skipped: plan.skipped,
    unmatchedCount: plan.unmatched.reduce((n, u) => n + u.count, 0),
    unmatched: plan.unmatched.slice(0, 50),
    problemCount: plan.problems.length,
    problems: plan.problems.slice(0, 50),
  };
}

export async function startReviewImportAction(
  jobId: string,
  mapping: ReviewImportMapping,
  importedFrom: string,
): Promise<{ error: string } | void> {
  const { tenant, job, payload } = await loadDraft(jobId);
  if (job.status !== "draft") return { error: "Dieser Import läuft schon." };
  const parsed = mappingSchema.safeParse(mapping);
  if (!parsed.success) return { error: "Ungültige Zuordnung." };
  const missing = missingReviewColumn(parsed.data);
  if (missing) return { error: missing };
  const from = importedFromSchema.safeParse(importedFrom);
  if (!from.success) return { error: from.error.issues[0]!.message };
  await withTenant(db, tenant.tenantId, (tx) =>
    queueJob(tx, job.id, {
      ...payload,
      mapping: parsed.data,
      importedFrom: from.data,
    } as unknown as Record<string, unknown>),
  );
  revalidatePath("/bewertungen/umzug");
  redirect(`/bewertungen/umzug/${job.id}`);
}

export async function discardReviewImportAction(jobId: string): Promise<void> {
  const { tenant, job, payload } = await loadDraft(jobId);
  if (job.status !== "draft") return;
  await withTenant(db, tenant.tenantId, (tx) => deleteJob(tx, job.id));
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (path) await rm(path, { force: true });
  revalidatePath("/bewertungen/umzug");
  redirect("/bewertungen/umzug");
}
