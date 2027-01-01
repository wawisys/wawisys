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
import { GROUP_PRICE_FIELDS, parseGroupPriceRows, suggestGroupPriceMapping } from "@wawisys/import";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import {
  describeTable,
  readMapping,
  readTable,
  tableResult,
  type TableResult,
} from "@/lib/table-upload";

/* Preisliste einer Kundengruppe per Datei (Sprint C17) */

/** Schritt 1: Datei lesen, Spalten vorschlagen */
export async function readGroupPriceFileAction(form: FormData) {
  await requirePermission("customers:write");
  return describeTable(form, suggestGroupPriceMapping);
}

async function run(
  tenantId: string,
  form: FormData,
  save: boolean,
): Promise<TableResult | { error: string }> {
  const groupId = z.uuid().safeParse(form.get("groupId"));
  if (!groupId.success) return { error: "Ungültige Gruppe." };
  const table = await readTable(form);
  if ("error" in table) return table;
  const mapping = readMapping(form, GROUP_PRICE_FIELDS);
  if (!mapping) return { error: "Ungültige Zuordnung." };
  if (mapping.sku === undefined)
    return { error: "Bitte die Spalte mit der Artikelnummer zuordnen." };
  if (mapping.price === undefined && mapping.tiers === undefined)
    return { error: "Bitte die Spalte mit dem Gruppenpreis oder den Staffelpreisen zuordnen." };
  const { rows, problems } = parseGroupPriceRows(table, mapping);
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
    return tableResult(
      plan.changes.length,
      [...problems, ...plan.problems],
      plan.ineffective.length > 0
        ? [
            `Nicht günstiger als der normale Preis, wirkt also nicht: ${plan.ineffective.slice(0, 50).join(", ")}`,
          ]
        : [],
    );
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
