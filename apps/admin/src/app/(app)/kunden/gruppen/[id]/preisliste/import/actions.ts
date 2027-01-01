"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  applyGroupPrices,
  CustomerGroupError,
  getCustomerGroup,
  GROUP_PRICE_MAX_ROWS,
  planGroupPrices,
  withTenant,
} from "@wawisys/db";
import {
  GROUP_PRICE_FIELDS,
  parseGroupPriceRows,
  parseTable,
  ParseError,
  suggestGroupPriceMapping,
  type GroupPriceField,
  type GroupPriceMapping,
  type GroupPriceProblem,
  type Table,
} from "@wawisys/import";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/*
 * Preisliste einer Kundengruppe per Datei (Sprint C17). Die Datei kommt bei jedem Schritt mit,
 * gespeichert wird sie nicht.
 */

const MAX_BYTES = 2 * 1024 * 1024;

const mappingSchema = z.partialRecord(
  z.enum(Object.keys(GROUP_PRICE_FIELDS) as [GroupPriceField, ...GroupPriceField[]]),
  z.number().int().min(0).max(500),
);

async function readTable(form: FormData): Promise<Table | { error: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei wählen." };
  if (file.size > MAX_BYTES) return { error: "Die Datei ist größer als 2 MB." };
  try {
    return await parseTable(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (error) {
    if (error instanceof ParseError) return { error: error.message };
    throw error;
  }
}

export interface GroupPriceFile {
  headers: string[];
  sample: string[][];
  rowCount: number;
  mapping: GroupPriceMapping;
}

/** Schritt 1: Datei lesen, Spalten vorschlagen */
export async function readGroupPriceFileAction(
  form: FormData,
): Promise<GroupPriceFile | { error: string }> {
  await requirePermission("customers:write");
  const table = await readTable(form);
  if ("error" in table) return table;
  return {
    headers: table.headers,
    sample: table.rows.slice(0, 50),
    rowCount: table.rows.length,
    mapping: suggestGroupPriceMapping(table.headers),
  };
}

export interface GroupPriceResult {
  changes: number;
  problemCount: number;
  problems: GroupPriceProblem[];
  /** Artikelnummern mit einem Preis, der nicht unter dem normalen liegt */
  ineffective: string[];
}

async function run(
  tenantId: string,
  form: FormData,
  save: boolean,
): Promise<GroupPriceResult | { error: string }> {
  const groupId = z.uuid().safeParse(form.get("groupId"));
  if (!groupId.success) return { error: "Ungültige Gruppe." };
  const table = await readTable(form);
  if ("error" in table) return table;
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("mapping") ?? "{}"));
  } catch {
    return { error: "Ungültige Zuordnung." };
  }
  const mapping = mappingSchema.safeParse(raw);
  if (!mapping.success) return { error: "Ungültige Zuordnung." };
  if (mapping.data.sku === undefined)
    return { error: "Bitte die Spalte mit der Artikelnummer zuordnen." };
  if (mapping.data.price === undefined && mapping.data.tiers === undefined)
    return { error: "Bitte die Spalte mit dem Gruppenpreis oder den Staffelpreisen zuordnen." };
  const { rows, problems } = parseGroupPriceRows(table, mapping.data);
  if (rows.length > GROUP_PRICE_MAX_ROWS)
    return {
      error: `Höchstens ${GROUP_PRICE_MAX_ROWS.toLocaleString("de-DE")} ausgefüllte Zeilen pro Datei.`,
    };
  try {
    const plan = await withTenant(db, tenantId, async (tx) => {
      const group = await getCustomerGroup(tx, groupId.data);
      if (!group) throw new CustomerGroupError("Diese Gruppe gibt es nicht mehr.");
      const planned = await planGroupPrices(tx, group.id, rows, { net: group.showNet });
      if (save) await applyGroupPrices(tx, tenantId, group.id, planned);
      return planned;
    });
    if (save) revalidatePath(`/kunden/gruppen/${groupId.data}`);
    const all = [...problems, ...plan.problems].sort((a, b) => a.line - b.line);
    return {
      changes: plan.changes.length,
      problemCount: all.length,
      problems: all.slice(0, 100).map(({ line, message }) => ({ line, message })),
      ineffective: plan.ineffective.slice(0, 50),
    };
  } catch (error) {
    if (error instanceof CustomerGroupError) return { error: error.message };
    throw error;
  }
}

/** Schritt 2: Probelauf – prüft und zählt, speichert nichts */
export async function previewGroupPricesAction(form: FormData) {
  const { tenant } = await requirePermission("customers:write");
  return run(tenant.tenantId, form, false);
}

/** Schritt 3: gute Zeilen übernehmen, fehlerhafte auslassen */
export async function importGroupPricesAction(form: FormData) {
  const { tenant } = await requirePermission("customers:write");
  return run(tenant.tenantId, form, true);
}
