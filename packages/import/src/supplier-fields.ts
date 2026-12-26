import { normalizeHeader } from "./fields.js";

/*
 * Lieferanten per Datei (Sprint K6): Zielfelder und Spalten-Vorschläge. Ohne Abhängigkeiten,
 * damit das Formular im Browser dieselbe Liste nutzt.
 */

export const SUPPLIER_IMPORT_FIELDS = {
  name: { label: "Name", hint: "Pflicht. Gibt es den Lieferanten schon, wird er ergänzt." },
  contactName: { label: "Ansprechpartner" },
  email: { label: "E-Mail", hint: "Für die Bestell-Mail." },
  phone: { label: "Telefon" },
  customerNumber: { label: "Unsere Kundennummer", hint: "Steht in der Bestellung." },
  street: { label: "Straße und Hausnummer" },
  postalCode: { label: "PLZ" },
  city: { label: "Ort" },
  country: { label: "Land", hint: "Ländercode (DE, AT) oder Name (Deutschland)." },
  leadTimeDays: { label: "Lieferzeit (Tage)", hint: "Ganze Tage von 0 bis 365." },
  notes: { label: "Notizen" },
  active: { label: "Aktiv", hint: "ja/nein; ohne Spalte bleibt es, wie es ist." },
} as const;

export type SupplierImportField = keyof typeof SUPPLIER_IMPORT_FIELDS;
/** Zielfeld → Spaltenindex in der Datei */
export type SupplierImportMapping = Partial<Record<SupplierImportField, number>>;

/** Bekannte Spaltennamen (normalisiert) aus deutschen Tabellen und gängigen Exporten */
const ALIASES: Record<SupplierImportField, string[]> = {
  name: [
    "lieferant",
    "lieferantenname",
    "name",
    "firma",
    "firmenname",
    "unternehmen",
    "supplier",
    "suppliername",
    "vendor",
    "company",
  ],
  contactName: ["ansprechpartner", "kontakt", "kontaktperson", "contact", "contactname"],
  email: ["email", "mail", "emailadresse", "bestellmail", "bestelladresse", "e-mail"],
  phone: ["telefon", "tel", "telefonnummer", "phone", "telephone"],
  customerNumber: [
    "kundennummer",
    "kundennr",
    "unserekundennummer",
    "kdnr",
    "customernumber",
    "accountnumber",
  ],
  street: ["straße", "strasse", "straßeundhausnummer", "adresse", "anschrift", "street", "address"],
  postalCode: ["plz", "postleitzahl", "zip", "zipcode", "postalcode", "postcode"],
  city: ["ort", "stadt", "city", "town"],
  country: ["land", "ländercode", "country", "countrycode"],
  leadTimeDays: ["lieferzeit", "lieferzeittage", "lieferzeitintagen", "leadtime", "leadtimedays"],
  notes: ["notizen", "notiz", "bemerkung", "bemerkungen", "anmerkung", "notes", "note", "comment"],
  active: ["aktiv", "active", "status"],
};

/** Zuordnung vorschlagen; jede Spalte höchstens einmal, Reihenfolge der Aliase zählt. */
export function suggestSupplierMapping(headers: string[]): SupplierImportMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: SupplierImportMapping = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [SupplierImportField, string[]][]) {
    for (const alias of aliases.map(normalizeHeader)) {
      const index = normalized.findIndex((h, i) => !used.has(i) && h === alias);
      if (index >= 0) {
        mapping[field] = index;
        used.add(index);
        break;
      }
    }
  }
  return mapping;
}
