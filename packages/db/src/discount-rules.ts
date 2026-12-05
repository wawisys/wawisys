import { formatPrice } from "./catalog-rules.js";

/*
 * Rabattcodes ohne Datenbank (Sprint P2): Code prüfen, Nachlass rechnen und auf die Positionen
 * verteilen. Beträge in Cent, brutto. Auch im Browser nutzbar (Export "@wawisys/db/discounts").
 */

export type DiscountKind = "percent" | "amount" | "free_shipping";

export interface DiscountRule {
  code: string;
  kind: DiscountKind;
  value: number;
  minSubtotal: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  active: boolean;
}

export const DISCOUNT_KINDS: Record<DiscountKind, string> = {
  percent: "Prozent",
  amount: "Fester Betrag",
  free_shipping: "Gratisversand",
};

export const DISCOUNT_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;

/** Eingabe des Kunden → gespeicherte Form: ohne Leerzeichen, Großbuchstaben */
export function normalizeDiscountCode(input: string): string {
  return input.replace(/\s+/g, "").toUpperCase();
}

/** „10 %“, „5,00 €“, „Gratisversand“ */
export function describeDiscountCode(rule: Pick<DiscountRule, "kind" | "value">): string {
  if (rule.kind === "percent") return `${rule.value} %`;
  if (rule.kind === "amount") return formatPrice(rule.value);
  return "Gratisversand";
}

const berlinDay = (d: Date) =>
  d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium" });

/**
 * Gilt der Code für diesen Warenwert jetzt? null = ja, sonst der Grund für den Kunden. Grenzen je
 * Kunde und insgesamt prüft die Datenbank-Schicht (sie braucht die Einlösungen).
 */
export function discountProblem(
  rule: DiscountRule,
  subtotal: number,
  now = new Date(),
): string | null {
  if (!rule.active) return "Dieser Code ist nicht gültig.";
  if (rule.startsAt && now < rule.startsAt)
    return `Dieser Code gilt erst ab ${berlinDay(rule.startsAt)}.`;
  if (rule.endsAt && now >= rule.endsAt) return "Dieser Code ist abgelaufen.";
  if (rule.minSubtotal !== null && subtotal < rule.minSubtotal) {
    return `Dieser Code gilt ab ${formatPrice(rule.minSubtotal)} Warenwert – es fehlen noch ${formatPrice(rule.minSubtotal - subtotal)}.`;
  }
  return null;
}

/**
 * Betrag im Verhältnis der Gewichte aufteilen (größter Rest), keine Zeile über ihr Gewicht. Die
 * Summe ist immer genau `amount`, solange `amount` ≤ Summe der Gewichte.
 */
export function allocateDiscount(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const capped = Math.min(amount, total);
  const exact = weights.map((w) => (capped * w) / total);
  const parts = exact.map(Math.floor);
  let rest = capped - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest === 0) break;
    if (parts[i]! < weights[i]!) {
      parts[i]! += 1;
      rest -= 1;
    }
  }
  return parts;
}

export interface AppliedDiscount {
  code: string;
  kind: DiscountKind;
  /** Nachlass auf die Waren (Cent) */
  discount: number;
  /** Anteil je Zeile, gleiche Reihenfolge wie `lineTotals` */
  lines: number[];
  /** Gratisversand: der Versand entfällt */
  freeShipping: boolean;
}

/**
 * Nachlass eines gültigen Codes. Prozent und fester Betrag mindern die Waren (höchstens auf 0),
 * nie den Versand; verteilt wird nach dem Wert der Zeilen, damit die Steuer je Satz anteilig sinkt.
 */
export function applyDiscountCode(
  rule: Pick<DiscountRule, "code" | "kind" | "value">,
  lineTotals: number[],
): AppliedDiscount {
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const discount =
    rule.kind === "percent"
      ? Math.round((subtotal * rule.value) / 100)
      : rule.kind === "amount"
        ? Math.min(rule.value, subtotal)
        : 0;
  return {
    code: rule.code,
    kind: rule.kind,
    discount,
    lines: allocateDiscount(discount, lineTotals),
    freeShipping: rule.kind === "free_shipping",
  };
}
