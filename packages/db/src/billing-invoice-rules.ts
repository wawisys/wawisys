import type { InvoiceData, InvoiceParty } from "./invoice-rules.js";
import { BILLING_LABELS, tariffLabel, type AiRuns, type Billing, type PlanId } from "./plans.js";

/*
 * Rechnungen von wawisys an die Händler für den Tarif (Sprint T3), ohne Datenbank. Je Zahlung bei
 * PayPal eine Rechnung, je Erstattung eine Gutschrift (Rechnungskorrektur). Vorerst nur Firmen mit
 * Sitz in Deutschland (Len, 25.12.): immer 19 % USt, kein Reverse Charge.
 */

export const TARIFF_TAX_RATE = 19;

/** Tarife gibt es vorerst nur für Firmen mit Sitz in Deutschland (Len, 25.12.) */
export const TARIFF_COUNTRIES = ["DE"] as const;

export const TARIFF_COUNTRY_NOTE =
  "wawisys-Tarife gibt es vorerst nur für Firmen mit Sitz in Deutschland. Für Firmen in anderen Ländern folgt die Abrechnung später – bis dahin nutzt du wawisys mit den Grenzen von Start.";

export type BillingSeller = InvoiceData["seller"];

/** WS-2026-00001 – eigene Reihe je Kalenderjahr, Rechnungen und Gutschriften gemeinsam */
export function formatBillingInvoiceNumber(year: number, number: number): string {
  return `WS-${year}-${String(number).padStart(5, "0")}`;
}

/** Datum in Berliner Zeit als YYYY-MM-DD */
export function berlinIsoDate(date: Date): string {
  return date.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

/** Brutto (Cent) in netto und Steuer zu 19 % */
export function splitGross(gross: number, rate = TARIFF_TAX_RATE) {
  const net = Math.round((gross * 100) / (100 + rate));
  return { gross, net, tax: gross - net };
}

/**
 * Leistungszeitraum einer Zahlung: ab dem Zahltag einen Monat bzw. ein Jahr, bis zum Vortag.
 * Monatsenden werden gekappt: Zahlung am 31.01. → 31.01. bis 27.02. (28.02. ist der nächste Termin).
 */
export function servicePeriod(paidAt: Date, billing: Billing) {
  const start = berlinIsoDate(paidAt);
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  const months = billing === "monthly" ? 1 : 12;
  const targetMonth = m - 1 + months;
  const ty = y + Math.floor(targetMonth / 12);
  const tm = targetMonth % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(ty, tm, Math.min(d, lastDay)));
  next.setUTCDate(next.getUTCDate() - 1);
  return { periodStart: start, periodEnd: next.toISOString().slice(0, 10) };
}

/** Bezeichnung der Leistung auf der Rechnung */
export function tariffLineTitle(plan: PlanId, billing: Billing, aiRuns: AiRuns = 0): string {
  return `wawisys Tarif ${tariffLabel(plan, aiRuns)}, ${BILLING_LABELS[billing]}`;
}

/**
 * Eingefrorene Rechnungsdaten einer Tarifzahlung. `credit` macht daraus eine Gutschrift über
 * `grossCents` zur genannten Rechnung (z. B. der nicht genutzte Rest beim Upgrade).
 */
export function tariffInvoiceData(input: {
  seller: BillingSeller;
  buyer: InvoiceParty;
  plan: PlanId;
  billing: Billing;
  /** Zusatzpaket „+ KI“ (Läufe im Monat); fehlt = keins */
  aiRuns?: AiRuns;
  grossCents: number;
  /** Zeitpunkt der Zahlung bzw. der Erstattung */
  paidAt: Date;
  period: { periodStart: string; periodEnd: string };
  /** Abo-Nummer bei PayPal (I-…) */
  reference: string;
  credit?: { invoiceNumber: string; invoiceDate: string; reason: string } | null;
}): InvoiceData {
  const amounts = splitGross(input.grossCents);
  const day = berlinIsoDate(input.paidAt);
  return {
    seller: input.seller,
    buyer: input.buyer,
    shipTo: input.buyer,
    orderNumber: 0,
    orderDate: day,
    deliveryDate: input.period.periodStart,
    lines: [
      {
        sku: "",
        title: tariffLineTitle(input.plan, input.billing, input.aiRuns ?? 0),
        label: "",
        quantity: 1,
        unitPrice: input.grossCents,
        lineTotal: input.grossCents,
        taxRate: TARIFF_TAX_RATE,
      },
    ],
    shipping: { label: "", gross: 0 },
    discount: null,
    taxGroups: [{ rate: TARIFF_TAX_RATE, ...amounts }],
    total: amounts,
    smallBusiness: false,
    payment: { provider: "paypal", paidAt: day },
    service: { ...input.period, reference: input.reference },
    creditNote: input.credit ? { ...input.credit, refund: "refunded" } : null,
  };
}
