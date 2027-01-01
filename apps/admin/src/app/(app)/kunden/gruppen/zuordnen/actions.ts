"use server";

import { revalidatePath } from "next/cache";
import {
  applyGroupAssignments,
  GROUP_ASSIGNMENT_MAX_ROWS,
  planGroupAssignments,
  withTenant,
} from "@wawisys/db";
import {
  GROUP_ASSIGNMENT_FIELDS,
  parseGroupAssignmentRows,
  suggestGroupAssignmentMapping,
} from "@wawisys/import";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import {
  describeTable,
  readMapping,
  readTable,
  tableResult,
  type TableResult,
} from "@/lib/table-upload";

/* Kunden per Datei den Gruppen zuordnen (Sprint C18) */

/** Schritt 1: Datei lesen, Spalten vorschlagen */
export async function readAssignmentFileAction(form: FormData) {
  await requirePermission("customers:write");
  return describeTable(form, suggestGroupAssignmentMapping);
}

async function run(
  tenantId: string,
  form: FormData,
  save: boolean,
): Promise<TableResult | { error: string }> {
  const table = await readTable(form);
  if ("error" in table) return table;
  const mapping = readMapping(form, GROUP_ASSIGNMENT_FIELDS);
  if (!mapping) return { error: "Ungültige Zuordnung." };
  if (mapping.number === undefined && mapping.email === undefined)
    return { error: "Bitte die Spalte mit der Kundennummer oder der E-Mail zuordnen." };
  if (mapping.group === undefined)
    return { error: "Bitte die Spalte mit der Kundengruppe zuordnen." };
  const { rows, problems } = parseGroupAssignmentRows(table, mapping);
  if (rows.length > GROUP_ASSIGNMENT_MAX_ROWS)
    return {
      error: `Höchstens ${GROUP_ASSIGNMENT_MAX_ROWS.toLocaleString("de-DE")} ausgefüllte Zeilen pro Datei.`,
    };
  const plan = await withTenant(db, tenantId, async (tx) => {
    const planned = await planGroupAssignments(tx, rows);
    if (save) await applyGroupAssignments(tx, planned.changes);
    return planned;
  });
  if (save) revalidatePath("/kunden", "layout");
  const notes: string[] = [];
  if (plan.unchanged > 0)
    notes.push(
      plan.unchanged === 1
        ? "1 Kunde ist schon richtig zugeordnet."
        : `${plan.unchanged} Kunden sind schon richtig zugeordnet.`,
    );
  if (plan.withoutEmail > 0)
    notes.push(
      `${plan.withoutEmail} ${plan.withoutEmail === 1 ? "Kunde hat" : "Kunden haben"} keine E-Mail-Adresse. Ohne Anmeldung im Shop gelten die Gruppenpreise nicht.`,
    );
  return tableResult(plan.changes.length, [...problems, ...plan.problems], notes);
}

/** Schritt 2: Probelauf – prüft und zählt, speichert nichts */
export async function previewAssignmentsAction(form: FormData) {
  const { tenant } = await requirePermission("customers:write");
  return run(tenant.tenantId, form, false);
}

/** Schritt 3: gute Zeilen übernehmen, fehlerhafte auslassen */
export async function importAssignmentsAction(form: FormData) {
  const { tenant } = await requirePermission("customers:write");
  return run(tenant.tenantId, form, true);
}
