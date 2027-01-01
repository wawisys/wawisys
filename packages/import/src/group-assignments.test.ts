import { describe, expect, it } from "vitest";
import { suggestGroupAssignmentMapping } from "./group-assignment-fields.js";
import { parseGroupAssignmentRows } from "./group-assignments.js";

describe("Kunden den Gruppen zuordnen (C18)", () => {
  it("erkennt die Spalten des Kundenexports", () => {
    expect(
      suggestGroupAssignmentMapping(["Kundennummer", "Vorname", "E-Mail", "Kundengruppe"]),
    ).toEqual({ number: 0, email: 2, group: 3 });
    expect(suggestGroupAssignmentMapping(["Mail", "Preisgruppe"])).toEqual({ email: 0, group: 1 });
  });

  it("leer bleibt unverändert, „keine“ nimmt heraus, Fehler nennen die Zeile", () => {
    const table = {
      headers: ["Kundennummer", "E-Mail", "Kundengruppe"],
      rows: [
        ["10001", "", "Händler"],
        ["10002", "a@example.com", ""],
        ["", "b@example.com", "keine"],
        ["", "", "Händler"],
        ["K-77", "", "Händler"],
        ["99999999999", "", "Händler"],
        ["10003", "", "'-10 %"],
      ],
    };
    const { rows, problems } = parseGroupAssignmentRows(table, { number: 0, email: 1, group: 2 });
    expect(rows).toEqual([
      { line: 2, number: 10001, email: undefined, group: "Händler" },
      { line: 4, number: undefined, email: "b@example.com", group: null },
      { line: 8, number: 10003, email: undefined, group: "-10 %" },
    ]);
    expect(problems.map((p) => p.line)).toEqual([5, 6, 7]);
  });
});
