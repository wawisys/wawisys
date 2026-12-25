import type { TaxGroup } from "./order-rules.js";

/*
 * Rechnungen ohne Datenbank: Pflichtangaben nach § 14 Abs. 4 UStG prüfen, Nummern formatieren.
 * Der Aufbau von InvoiceData folgt den Begriffen der E-Rechnung (EN 16931: Verkäufer, Käufer,
 * Positionen, Steueraufschlüsselung), damit XRechnung/ZUGFeRD später nur ein Ausgabeformat ist.
 */

export interface InvoiceParty {
  name: string;
  company?: string | null;
  street: string;
  street2?: string | null;
  postalCode: string;
  city: string;
  country: string;
  email?: string | null;
}

export interface InvoiceData {
  seller: InvoiceParty & {
    phone: string | null;
    vatId: string | null;
    taxNumber: string | null;
    bankAccountHolder: string | null;
    iban: string | null;
    bic: string | null;
    /** Handelsregister und Vertretung (§ 35a GmbHG), z. B. für Rechnungen von wawisys (T3) */
    register?: string[] | null;
  };
  buyer: InvoiceParty;
  shipTo: InvoiceParty;
  orderNumber: number;
  orderDate: string;
  /** Lieferdatum = Versandtag (ISO-Datum) */
  deliveryDate: string;
  lines: {
    sku: string;
    title: string;
    label: string;
    quantity: number;
    /** Brutto je Stück und je Zeile (Cent) */
    unitPrice: number;
    lineTotal: number;
    taxRate: number;
  }[];
  shipping: { label: string; gross: number };
  /** Rabattcode (P2) auf die Waren; beim Gratisversand `gross` 0 und der Versand 0. Fehlt bei alten Rechnungen */
  discount?: { code: string; gross: number } | null;
  taxGroups: TaxGroup[];
  total: { gross: number; net: number; tax: number };
  smallBusiness: boolean;
  /** `dueDate` (YYYY-MM-DD): Kauf auf Rechnung (O2), zahlbar bis; sonst fehlt es */
  payment: { provider: string; paidAt: string | null; dueDate?: string | null };
  /**
   * Nur bei Gutschriften (C8): die korrigierte Rechnung, wie der Betrag zurückkommt und warum.
   * Bei einer Gutschrift heißt `payment.paidAt` „erstattet am“.
   */
  /**
   * Nur bei Leistungen statt Waren, etwa dem wawisys-Tarif (T3): Leistungszeitraum (ISO-Daten)
   * statt Lieferdatum, Bezug (z. B. Abo-Nummer) statt Bestellnummer, kein Versand.
   */
  service?: { periodStart: string; periodEnd: string; reference: string } | null;
  creditNote?: {
    invoiceNumber: string;
    invoiceDate: string;
    refund: "refunded" | "manual" | "credited";
    reason: string;
  } | null;
}

/** Was fürs Firmenprofil noch fehlt, damit Rechnungen die Pflichtangaben tragen */
export function missingInvoiceFields(
  company: {
    legalName: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    vatId: string | null;
    taxNumber: string | null;
  } | null,
): string[] {
  if (!company) return ["Firmenprofil"];
  const missing: string[] = [];
  if (!company.legalName?.trim()) missing.push("Firmenname");
  if (!company.street?.trim() || !company.postalCode?.trim() || !company.city?.trim()) {
    missing.push("Anschrift");
  }
  if (!company.vatId?.trim() && !company.taxNumber?.trim()) {
    missing.push("Steuernummer oder USt-ID");
  }
  return missing;
}

/** RE-00042 bzw. TEST-00007 (Testbestellungen haben eine eigene Reihe) */
export function formatInvoiceNumber(number: number, test: boolean): string {
  return `${test ? "TEST" : "RE"}-${String(number).padStart(5, "0")}`;
}
