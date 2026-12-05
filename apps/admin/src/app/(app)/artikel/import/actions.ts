"use server";

import { readFile, rm } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deleteJob, findVariantsBySkus, getJob, queueJob, withTenant } from "@wawisys/db";
import {
  buildGroups,
  IMPORT_FIELDS,
  parseTable,
  type Mapping,
  type RowError,
} from "@wawisys/import";
import { resolveInside } from "@wawisys/media";
import { db } from "@/lib/db";
import { PRODUCT_IMPORT, type ProductImportPayload } from "@/lib/jobs/product-import";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

const mappingSchema = z.partialRecord(
  z.enum(
    Object.keys(IMPORT_FIELDS) as [keyof typeof IMPORT_FIELDS, ...(keyof typeof IMPORT_FIELDS)[]],
  ),
  z.number().int().min(0).max(500),
);

async function loadDraft(jobId: string) {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().parse(jobId);
  const job = await withTenant(db, tenant.tenantId, (tx) => getJob(tx, id));
  if (!job || job.type !== PRODUCT_IMPORT) throw new Error("Import nicht gefunden.");
  return { tenant, job, payload: job.payload as unknown as ProductImportPayload };
}

export interface PreviewResult {
  groups: number;
  variants: number;
  toCreate: number;
  toUpdate: number;
  errorCount: number;
  errors: RowError[];
}

/** Probelauf: Datei mit der Zuordnung prüfen und zählen, was neu und was Aktualisierung wäre. */
export async function previewImportAction(
  jobId: string,
  mapping: Mapping,
): Promise<PreviewResult | { error: string }> {
  const { tenant, payload } = await loadDraft(jobId);
  const parsedMapping = mappingSchema.safeParse(mapping);
  if (!parsedMapping.success) return { error: "Ungültige Zuordnung." };
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (!path) return { error: "Datei nicht gefunden." };
  const table = await parseTable(await readFile(path), payload.filename);
  const built = buildGroups(table.headers, table.rows, parsedMapping.data);
  const skus = built.groups.flatMap((g) => g.variants.map((v) => v.sku));
  const existing = new Set(
    (await withTenant(db, tenant.tenantId, (tx) => findVariantsBySkus(tx, skus))).map((v) => v.sku),
  );
  const toUpdate = built.groups.filter((g) => g.variants.some((v) => existing.has(v.sku))).length;
  return {
    groups: built.groups.length,
    variants: built.validRows,
    toCreate: built.groups.length - toUpdate,
    toUpdate,
    errorCount: built.errors.length,
    errors: built.errors.slice(0, 50),
  };
}

export async function startImportAction(
  jobId: string,
  mapping: Mapping,
): Promise<{ error: string } | void> {
  const { tenant, job, payload } = await loadDraft(jobId);
  const parsedMapping = mappingSchema.safeParse(mapping);
  if (!parsedMapping.success) return { error: "Ungültige Zuordnung." };
  if (parsedMapping.data.sku === undefined) return { error: "Bitte die SKU-Spalte zuordnen." };
  await withTenant(db, tenant.tenantId, (tx) =>
    queueJob(tx, job.id, { ...payload, mapping: parsedMapping.data } as unknown as Record<
      string,
      unknown
    >),
  );
  revalidatePath("/artikel/import");
  redirect(`/artikel/import/${job.id}`);
}

export async function discardImportAction(jobId: string): Promise<void> {
  const { tenant, job, payload } = await loadDraft(jobId);
  if (job.status !== "draft") return;
  await withTenant(db, tenant.tenantId, (tx) => deleteJob(tx, job.id));
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (path) await rm(path, { force: true });
  revalidatePath("/artikel/import");
  redirect("/artikel/import");
}
