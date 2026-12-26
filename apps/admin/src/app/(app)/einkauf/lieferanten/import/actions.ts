"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { importSupplier, supplierNamesByKey, withTenant } from "@wawisys/db";
import {
  MAX_SUPPLIER_ROWS,
  parseSupplierRows,
  parseTable,
  ParseError,
  SUPPLIER_IMPORT_FIELDS,
  suggestSupplierMapping,
  type SupplierImportField,
  type SupplierImportMapping,
  type SupplierRowProblem,
  type Table,
} from "@wawisys/import";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/*
 * Lieferanten per Datei (Sprint K6). Lieferantenlisten sind klein: Die Datei kommt bei jedem
 * Schritt mit, gespeichert wird sie nicht.
 */

const MAX_BYTES = 2 * 1024 * 1024;

const mappingSchema = z.partialRecord(
  z.enum(Object.keys(SUPPLIER_IMPORT_FIELDS) as [SupplierImportField, ...SupplierImportField[]]),
  z.number().int().min(0).max(500),
);

async function readTable(form: FormData): Promise<Table | { error: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei wählen." };
  if (file.size > MAX_BYTES) return { error: "Die Datei ist größer als 2 MB." };
  try {
    const table = await parseTable(Buffer.from(await file.arrayBuffer()), file.name);
    if (table.rows.length > MAX_SUPPLIER_ROWS)
      return {
        error: `Höchstens ${MAX_SUPPLIER_ROWS.toLocaleString("de-DE")} Lieferanten pro Datei.`,
      };
    return table;
  } catch (error) {
    if (error instanceof ParseError) return { error: error.message };
    throw error;
  }
}

function readMapping(form: FormData): SupplierImportMapping | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("mapping") ?? "{}"));
  } catch {
    return { error: "Ungültige Zuordnung." };
  }
  const parsed = mappingSchema.safeParse(raw);
  if (!parsed.success) return { error: "Ungültige Zuordnung." };
  if (parsed.data.name === undefined)
    return { error: "Bitte die Spalte mit dem Namen des Lieferanten zuordnen." };
  return parsed.data;
}

export interface SupplierFile {
  headers: string[];
  sample: string[][];
  rowCount: number;
  mapping: SupplierImportMapping;
}

/** Schritt 1: Datei lesen, Spalten vorschlagen */
export async function readSupplierFileAction(
  form: FormData,
): Promise<SupplierFile | { error: string }> {
  await requirePermission("purchasing:write");
  const table = await readTable(form);
  if ("error" in table) return table;
  return {
    headers: table.headers,
    sample: table.rows.slice(0, 5),
    rowCount: table.rows.length,
    mapping: suggestSupplierMapping(table.headers),
  };
}

export interface SupplierPreview {
  toCreate: string[];
  toUpdate: string[];
  problemCount: number;
  problems: SupplierRowProblem[];
}

async function plan(form: FormData) {
  const table = await readTable(form);
  if ("error" in table) return table;
  const mapping = readMapping(form);
  if ("error" in mapping) return mapping;
  return parseSupplierRows(table, mapping);
}

/** Schritt 2: Probelauf – prüft und zählt, speichert nichts */
export async function previewSupplierImportAction(
  form: FormData,
): Promise<SupplierPreview | { error: string }> {
  const { tenant } = await requirePermission("purchasing:write");
  const result = await plan(form);
  if ("error" in result) return result;
  const existing = await withTenant(db, tenant.tenantId, (tx) =>
    supplierNamesByKey(
      tx,
      result.rows.map((r) => r.name),
    ),
  );
  const toCreate: string[] = [];
  const toUpdate: string[] = [];
  for (const row of result.rows) {
    const found = existing.get(row.name.toLowerCase());
    if (found) toUpdate.push(found);
    else toCreate.push(row.name);
  }
  return {
    toCreate,
    toUpdate,
    problemCount: result.problems.length,
    problems: result.problems.slice(0, 100),
  };
}

export interface SupplierImportResult {
  created: number;
  updated: number;
  skipped: number;
}

/** Schritt 3: gute Zeilen übernehmen, fehlerhafte auslassen */
export async function importSuppliersAction(
  form: FormData,
): Promise<SupplierImportResult | { error: string }> {
  const { tenant } = await requirePermission("purchasing:write");
  const result = await plan(form);
  if ("error" in result) return result;
  if (result.rows.length === 0) return { error: "Keine Zeile ohne Fehler – nichts zu übernehmen." };
  const { tenantId } = tenant;
  let created = 0;
  await withTenant(db, tenantId, async (tx) => {
    for (const row of result.rows) {
      if ((await importSupplier(tx, tenantId, row)).created) created++;
    }
  });
  revalidatePath("/einkauf", "layout");
  return { created, updated: result.rows.length - created, skipped: result.problems.length };
}
