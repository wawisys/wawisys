import type { GroupAssignmentInput } from "@wawisys/db";
import type { GroupAssignmentField, GroupAssignmentMapping } from "./group-assignment-fields.js";
import type { Table } from "./parse.js";

/* Kunden und ihre Gruppe aus einer Datei (Sprint C18): Zellen lesen, ohne Datenbank */

/** Größte Zahl der Spalte `customers.number` (int4) */
const MAX_NUMBER = 2_147_483_647;

export function parseGroupAssignmentRows(
  table: Table,
  mapping: GroupAssignmentMapping,
): { rows: GroupAssignmentInput[]; problems: { line: number; message: string }[] } {
  const rows: GroupAssignmentInput[] = [];
  const problems: { line: number; message: string }[] = [];
  table.rows.forEach((cells, i) => {
    const line = i + 2;
    const cell = (field: GroupAssignmentField) => {
      const index = mapping[field];
      // Der Export stellt Zellen wie „-10 %“ ein Hochkomma voran (Schutz vor Formeln in Excel)
      return index === undefined ? "" : (cells[index] ?? "").trim().replace(/^'(?=[=+\-@])/, "");
    };
    const group = cell("group");
    if (!group) return;
    const numberText = cell("number");
    const email = cell("email") || undefined;
    if (!numberText && !email) {
      problems.push({ line, message: "Kundennummer oder E-Mail fehlt." });
      return;
    }
    const number = numberText ? Number(numberText) : undefined;
    if (number !== undefined && (!/^\d+$/.test(numberText) || number > MAX_NUMBER)) {
      problems.push({ line, message: `Kundennummer „${numberText}“ ist keine Zahl wie 10001.` });
      return;
    }
    rows.push({ line, number, email, group: /^(keine?|-|–)$/i.test(group) ? null : group });
  });
  return { rows, problems };
}
