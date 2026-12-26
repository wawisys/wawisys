import type { Table } from "./parse.js";
import type { SupplierImportField, SupplierImportMapping } from "./supplier-fields.js";

/*
 * Lieferanten per Datei (Sprint K6): Zeilen prüfen. Leere Zellen fehlen im Ergebnis – beim
 * Import bleibt dort der alte Wert stehen. Fehlerhafte Zeilen werden ausgelassen und gemeldet.
 */

/** Eine geprüfte Zeile; fehlende Felder = Zelle leer oder Spalte nicht zugeordnet */
export interface SupplierImportRow {
  /** Zeile in der Datei (Kopfzeile = 1) */
  line: number;
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  customerNumber?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  leadTimeDays?: number;
  notes?: string;
  active?: boolean;
}

export interface SupplierRowProblem {
  line: number;
  message: string;
}

export const MAX_SUPPLIER_ROWS = 5000;

const MAX_LENGTH: Partial<Record<SupplierImportField, number>> = {
  name: 200,
  contactName: 200,
  phone: 50,
  customerNumber: 100,
  street: 200,
  postalCode: 20,
  city: 100,
  notes: 5000,
};

const LABEL: Record<SupplierImportField, string> = {
  name: "Name",
  contactName: "Ansprechpartner",
  email: "E-Mail",
  phone: "Telefon",
  customerNumber: "Kundennummer",
  street: "Straße",
  postalCode: "PLZ",
  city: "Ort",
  country: "Land",
  leadTimeDays: "Lieferzeit",
  notes: "Notizen",
  active: "Aktiv",
};

/** Ländernamen, wie sie in deutschen Tabellen stehen (klein, ohne Leerzeichen) */
const COUNTRY_NAMES: Record<string, string> = {
  deutschland: "DE",
  germany: "DE",
  österreich: "AT",
  oesterreich: "AT",
  austria: "AT",
  schweiz: "CH",
  switzerland: "CH",
  niederlande: "NL",
  netherlands: "NL",
  holland: "NL",
  belgien: "BE",
  belgium: "BE",
  luxemburg: "LU",
  luxembourg: "LU",
  frankreich: "FR",
  france: "FR",
  italien: "IT",
  italy: "IT",
  spanien: "ES",
  spain: "ES",
  portugal: "PT",
  polen: "PL",
  poland: "PL",
  tschechien: "CZ",
  dänemark: "DK",
  daenemark: "DK",
  denmark: "DK",
  schweden: "SE",
  sweden: "SE",
  großbritannien: "GB",
  grossbritannien: "GB",
  vereinigteskönigreich: "GB",
  unitedkingdom: "GB",
  china: "CN",
  usa: "US",
  vereinigtestaaten: "US",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const YES = new Set(["ja", "j", "yes", "y", "x", "1", "true", "wahr", "aktiv", "active"]);
const NO = new Set(["nein", "n", "no", "0", "false", "falsch", "inaktiv", "inactive"]);

export function parseCountry(cell: string): string | null {
  const v = cell.trim();
  if (/^[a-z]{2}$/i.test(v)) return v.toUpperCase();
  return COUNTRY_NAMES[v.toLowerCase().replace(/[\s.-]/g, "")] ?? null;
}

/** „14“, „14 Tage“, „1 Tag“ → Tage; sonst null */
export function parseLeadTime(cell: string): number | null {
  const m = /^(\d{1,3})\s*(tage?|d)?$/i.exec(cell.trim());
  if (!m) return null;
  const days = Number(m[1]);
  return days <= 365 ? days : null;
}

export function parseSupplierRows(
  table: Table,
  mapping: SupplierImportMapping,
): { rows: SupplierImportRow[]; problems: SupplierRowProblem[] } {
  const rows: SupplierImportRow[] = [];
  const problems: SupplierRowProblem[] = [];
  /** Name (klein) → Zeile, für Doppelte in der Datei */
  const seen = new Map<string, number>();

  table.rows.forEach((cells, i) => {
    const line = i + 2;
    const cell = (field: SupplierImportField) => {
      const index = mapping[field];
      return index === undefined ? "" : (cells[index] ?? "").trim();
    };
    const errors: string[] = [];
    const name = cell("name").replace(/\s+/g, " ");
    if (!name) {
      // Ganz leere Zeilen (bis auf nicht zugeordnete Spalten) still überspringen
      const mapped = Object.values(mapping).some((index) => (cells[index] ?? "").trim() !== "");
      if (mapped) problems.push({ line, message: "Name fehlt." });
      return;
    }
    const row: SupplierImportRow = { line, name };
    for (const field of Object.keys(MAX_LENGTH) as SupplierImportField[]) {
      const value = field === "name" ? name : cell(field);
      const max = MAX_LENGTH[field]!;
      if (value.length > max) {
        errors.push(`${LABEL[field]} hat mehr als ${max.toLocaleString("de-DE")} Zeichen.`);
      } else if (value && field !== "name") {
        (row as unknown as Record<string, string>)[field] = value;
      }
    }
    const email = cell("email").toLowerCase();
    if (email) {
      if (EMAIL.test(email) && email.length <= 254) row.email = email;
      else errors.push(`E-Mail „${email}“ ist keine gültige Adresse.`);
    }
    const country = cell("country");
    if (country) {
      const code = parseCountry(country);
      if (code) row.country = code;
      else errors.push(`Land „${country}“ unbekannt – bitte den Ländercode angeben, z. B. DE.`);
    }
    const lead = cell("leadTimeDays");
    if (lead) {
      const days = parseLeadTime(lead);
      if (days === null) errors.push(`Lieferzeit „${lead}“: ganze Tage von 0 bis 365.`);
      else row.leadTimeDays = days;
    }
    const active = cell("active").toLowerCase();
    if (active) {
      if (YES.has(active)) row.active = true;
      else if (NO.has(active)) row.active = false;
      else errors.push(`Aktiv „${cell("active")}“: bitte ja oder nein.`);
    }
    const key = name.toLowerCase();
    const first = seen.get(key);
    if (first !== undefined) errors.push(`„${name}“ steht schon in Zeile ${first}.`);
    else seen.set(key, line);

    if (errors.length > 0) problems.push({ line, message: errors.join(" ") });
    else rows.push(row);
  });
  return { rows, problems };
}
