/*
 * Spalten der Preisliste einer Kundengruppe (Sprint C17). Ohne Abhängigkeiten, damit das Formular
 * im Browser dieselbe Liste nutzt.
 */

export const GROUP_PRICE_FIELDS = {
  sku: { label: "Artikelnummer (SKU)", hint: "Pflicht, je Variante eine Zeile." },
  price: {
    label: "Gruppenpreis",
    hint: "Je Stück, z. B. 8,50. Leer = unverändert, „keiner“ entfernt ihn.",
  },
  tiers: {
    label: "Staffelpreise",
    hint: "Z. B. „ab 10: 8,50; ab 50: 7,90“ oder „ab 10: 5 %“. Leer = unverändert, „keine“ entfernt sie.",
  },
} as const;

export type GroupPriceField = keyof typeof GROUP_PRICE_FIELDS;
export type GroupPriceMapping = Partial<Record<GroupPriceField, number>>;

const ALIASES: Record<GroupPriceField, string[]> = {
  sku: ["artikelnummer", "sku", "artikelnr", "artnr", "variantsku", "nummer"],
  price: [
    "gruppenpreis",
    "gruppenpreisnetto",
    "gruppenpreisbrutto",
    "händlerpreis",
    "haendlerpreis",
    "b2bpreis",
    "nettopreis",
    "preis",
    "preisnetto",
    "preisbrutto",
    "price",
  ],
  tiers: ["staffelpreise", "staffelpreis", "staffel", "mengenstaffel", "mengenpreise"],
};

const normalize = (header: string) => header.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");

/** Zuordnung vorschlagen; jede Spalte höchstens einmal, Reihenfolge der Aliase zählt */
export function suggestGroupPriceMapping(headers: string[]): GroupPriceMapping {
  const names = headers.map(normalize);
  const mapping: GroupPriceMapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [GroupPriceField, string[]][]) {
    const alias = aliases.find((a) => names.includes(a));
    if (alias) mapping[field] = names.indexOf(alias);
  }
  return mapping;
}
