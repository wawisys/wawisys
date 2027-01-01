import { inArray, or } from "drizzle-orm";
import type { Tx } from "../client.js";
import { customerGroups, customers } from "../schema/index.js";

/*
 * Kunden den Kundengruppen zuordnen (Sprint C18) – für Datei und Claude: erst planen (speichert
 * nichts), dann anwenden. Wer nicht in der Liste steht, behält seine Gruppe. Meldungen enthalten
 * keine Kundendaten. Alle Funktionen erwarten withTenant.
 */

export const GROUP_ASSIGNMENT_MAX_ROWS = 10_000;
const CHUNK = 1000;

export interface GroupAssignmentInput {
  /** Zeile der Datei bzw. Stelle im Aufruf – kommt in Meldungen zurück */
  line: number;
  number?: number | undefined;
  email?: string | undefined;
  /** Name der Gruppe; null = aus der Gruppe nehmen */
  group: string | null;
}

export interface GroupAssignmentPlan {
  changes: { customerId: string; groupId: string | null }[];
  /** Kunden, die schon in dieser Gruppe sind */
  unchanged: number;
  /** Zugeordnete Kunden ohne E-Mail: können sich nicht anmelden, sehen die Preise also nicht */
  withoutEmail: number;
  problems: { line: number; message: string }[];
}

export async function planGroupAssignments(
  tx: Tx,
  rows: GroupAssignmentInput[],
): Promise<GroupAssignmentPlan> {
  const plan: GroupAssignmentPlan = { changes: [], unchanged: 0, withoutEmail: 0, problems: [] };
  const groups = new Map(
    (
      await tx.select({ id: customerGroups.id, name: customerGroups.name }).from(customerGroups)
    ).map((g) => [g.name.toLowerCase(), g.id]),
  );
  type Row = { id: string; number: number; email: string | null; groupId: string | null };
  const byNumber = new Map<number, Row>();
  const byEmail = new Map<string, Row>();
  for (const part of chunks(rows)) {
    const numbers = part.flatMap((r) => (r.number === undefined ? [] : [r.number]));
    const emails = part.flatMap((r) => (r.email ? [r.email.toLowerCase()] : []));
    if (numbers.length + emails.length === 0) continue;
    for (const c of await tx
      .select({
        id: customers.id,
        number: customers.number,
        email: customers.email,
        groupId: customers.customerGroupId,
      })
      .from(customers)
      .where(
        or(
          numbers.length > 0 ? inArray(customers.number, numbers) : undefined,
          emails.length > 0 ? inArray(customers.email, emails) : undefined,
        ),
      )) {
      byNumber.set(c.number, c);
      if (c.email) byEmail.set(c.email, c);
    }
  }

  const seen = new Map<string, number>();
  for (const row of rows) {
    const fail = (message: string) => plan.problems.push({ line: row.line, message });
    const email = row.email?.toLowerCase();
    const customer =
      row.number !== undefined ? byNumber.get(row.number) : email ? byEmail.get(email) : undefined;
    if (!customer) {
      fail(
        row.number !== undefined
          ? `Keinen Kunden mit der Kundennummer ${row.number} gefunden.`
          : "Keinen Kunden mit dieser E-Mail-Adresse gefunden.",
      );
      continue;
    }
    // Schutz vor Kundennummern aus einem anderen Programm: Die E-Mail muss dazu passen
    if (email && customer.email && customer.email !== email) {
      fail(`Die E-Mail-Adresse gehört nicht zur Kundennummer ${customer.number}.`);
      continue;
    }
    const groupId = row.group === null ? null : groups.get(row.group.toLowerCase());
    if (groupId === undefined) {
      fail(`Die Gruppe „${row.group}“ gibt es nicht. Bitte zuerst anlegen.`);
      continue;
    }
    const first = seen.get(customer.id);
    if (first !== undefined) {
      fail(`Dieser Kunde steht schon in Zeile ${first}.`);
      continue;
    }
    seen.set(customer.id, row.line);
    if (customer.groupId === groupId) {
      plan.unchanged++;
      continue;
    }
    if (groupId && !customer.email) plan.withoutEmail++;
    plan.changes.push({ customerId: customer.id, groupId });
  }
  return plan;
}

/** Geplante Zuordnungen speichern: eine Abfrage je Gruppe und 1.000 Kunden */
export async function applyGroupAssignments(
  tx: Tx,
  changes: GroupAssignmentPlan["changes"],
): Promise<void> {
  const byGroup = new Map<string | null, string[]>();
  for (const c of changes) {
    const ids = byGroup.get(c.groupId);
    if (ids) ids.push(c.customerId);
    else byGroup.set(c.groupId, [c.customerId]);
  }
  for (const [groupId, ids] of byGroup)
    for (const part of chunks(ids))
      await tx
        .update(customers)
        .set({ customerGroupId: groupId, updatedAt: new Date() })
        .where(inArray(customers.id, part));
}

function chunks<T>(rows: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) result.push(rows.slice(i, i + CHUNK));
  return result;
}
