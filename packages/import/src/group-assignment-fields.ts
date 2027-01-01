/*
 * Spalten für die Zuordnung der Kunden zu Gruppen (Sprint C18). Ohne Abhängigkeiten, damit das
 * Formular im Browser dieselbe Liste nutzt.
 */

export const GROUP_ASSIGNMENT_FIELDS = {
  number: { label: "Kundennummer", hint: "Die Nummer aus wawisys, z. B. 10001." },
  email: { label: "E-Mail", hint: "Reicht allein oder prüft die Kundennummer." },
  group: {
    label: "Kundengruppe",
    hint: "Name der Gruppe. Leer = unverändert, „keine“ nimmt den Kunden heraus.",
  },
} as const;

export type GroupAssignmentField = keyof typeof GROUP_ASSIGNMENT_FIELDS;
export type GroupAssignmentMapping = Partial<Record<GroupAssignmentField, number>>;

const ALIASES: Record<GroupAssignmentField, string[]> = {
  number: ["kundennummer", "kundennr", "kdnr", "customernumber"],
  email: ["email", "emailadresse", "mail", "customeremail"],
  group: ["kundengruppe", "gruppe", "preisgruppe", "customergroup", "group"],
};

const normalize = (header: string) => header.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");

/** Zuordnung vorschlagen; Reihenfolge der Aliase zählt */
export function suggestGroupAssignmentMapping(headers: string[]): GroupAssignmentMapping {
  const names = headers.map(normalize);
  const mapping: GroupAssignmentMapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [GroupAssignmentField, string[]][]) {
    const alias = aliases.find((a) => names.includes(a));
    if (alias) mapping[field] = names.indexOf(alias);
  }
  return mapping;
}
