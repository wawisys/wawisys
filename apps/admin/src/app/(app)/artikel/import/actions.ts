"use server";

import { readFile, rm } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  deleteJob,
  existingSupplierNames,
  findVariantsBySkus,
  getJob,
  queueJob,
  withTenant,
} from "@wawisys/db";
import {
  buildGroups,
  IMPORT_FIELDS,
  importSupplierNames,
  parseTable,
  type Mapping,
  type RowError,
} from "@wawisys/import";
import { resolveInside } from "@wawisys/media";
import { db } from "@/lib/db";
import { PRODUCT_IMPORT, type ProductImportPayload } from "@/lib/jobs/product-import";
import { allowed, requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

const mappingSchema = z.partialRecord(
  z.enum(
    Object.keys(IMPORT_FIELDS) as [keyof typeof IMPORT_FIELDS, ...(keyof typeof IMPORT_FIELDS)[]],
  ),
  z.number().int().min(0).max(500),
);

async function loadDraft(jobId: string) {
  const context = await requirePermission("products:write");
  const { tenant } = context;
  const id = z.uuid().parse(jobId);
  const job = await withTenant(db, tenant.tenantId, (tx) => getJob(tx, id));
  if (!job || job.type !== PRODUCT_IMPORT) throw new Error("Import nicht gefunden.");
  return { context, tenant, job, payload: job.payload as unknown as ProductImportPayload };
}

const SUPPLIER_FIELDS = [
  "supplier",
  "supplierSku",
  "purchasePrice",
  "supplierMinQuantity",
  "preferredSupplier",
] as const;

/** Lieferanten-Spalten (K5) legen Lieferanten an – dafür braucht es das Recht für den Einkauf */
function supplierColumnsDenied(
  context: Awaited<ReturnType<typeof loadDraft>>["context"],
  mapping: Mapping,
): string | null {
  if (!SUPPLIER_FIELDS.some((f) => mapping[f] !== undefined)) return null;
  return allowed(context, "purchasing:write")
    ? null
    : "Lieferanten-Spalten darf nur importieren, wer den Einkauf bearbeiten darf – bitte die Zuordnung entfernen.";
}

export interface PreviewResult {
  groups: number;
  variants: number;
  toCreate: number;
  toUpdate: number;
  errorCount: number;
  errors: RowError[];
  /** Lieferanten aus der Datei, die es noch nicht gibt (werden angelegt) */
  newSuppliers: string[];
}

/** Probelauf: Datei mit der Zuordnung prüfen und zählen, was neu und was Aktualisierung wäre. */
export async function previewImportAction(
  jobId: string,
  mapping: Mapping,
): Promise<PreviewResult | { error: string }> {
  const { context, tenant, payload } = await loadDraft(jobId);
  const parsedMapping = mappingSchema.safeParse(mapping);
  if (!parsedMapping.success) return { error: "Ungültige Zuordnung." };
  const denied = supplierColumnsDenied(context, parsedMapping.data);
  if (denied) return { error: denied };
  const path = resolveInside(STORAGE_ROOT, payload.file);
  if (!path) return { error: "Datei nicht gefunden." };
  const table = await parseTable(await readFile(path), payload.filename);
  const built = buildGroups(table.headers, table.rows, parsedMapping.data);
  const skus = built.groups.flatMap((g) => g.variants.map((v) => v.sku));
  const existing = new Set(
    (await withTenant(db, tenant.tenantId, (tx) => findVariantsBySkus(tx, skus))).map((v) => v.sku),
  );
  const toUpdate = built.groups.filter((g) => g.variants.some((v) => existing.has(v.sku))).length;
  const supplierNames = importSupplierNames(built.groups);
  const known = await withTenant(db, tenant.tenantId, (tx) =>
    existingSupplierNames(tx, supplierNames),
  );
  return {
    newSuppliers: supplierNames.filter((n) => !known.has(n.toLowerCase())),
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
  const { context, tenant, job, payload } = await loadDraft(jobId);
  const parsedMapping = mappingSchema.safeParse(mapping);
  if (!parsedMapping.success) return { error: "Ungültige Zuordnung." };
  const denied = supplierColumnsDenied(context, parsedMapping.data);
  if (denied) return { error: denied };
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
