/*
 * Marge und Rohertrag (Einkauf ausbauen): reine Regeln, die Abfragen stehen in queries/margin.ts.
 *
 * - Umsatz netto einer Position: Zeilensumme brutto − Rabattanteil − Umsatzsteuer (die Steuer ist
 *   schon auf den Betrag nach Rabatt gerechnet). Versandkosten zählen nicht dazu.
 * - Wareneinsatz: EK netto je Stück (beim Kauf festgehalten) × Menge.
 * - Rohertrag = Umsatz netto − Wareneinsatz, nur über Positionen mit bekanntem EK; der Umsatz ohne
 *   EK steht getrennt daneben, damit die Marge nicht geschönt wird.
 * - Rücksendungen: die Erstattung (netto) mindert den Umsatz; kommt die Ware zurück ins Lager,
 *   mindert sie auch den Wareneinsatz.
 */

import type { Period } from "./datev.js";

/** Netto aus Brutto bei einem Steuersatz in Prozent, kaufmännisch gerundet */
export function netFromGross(gross: number, taxRate: number): number {
  return Math.round((gross * 100) / (100 + taxRate));
}

export interface MarginLine {
  /** Umsatz netto nach Rabatt und Rücksendungen */
  revenue: number;
  /** Wareneinsatz netto; null = EK unbekannt */
  cost: number | null;
}

export interface MarginTotals {
  /** Umsatz netto aller Positionen */
  revenue: number;
  /** davon mit bekanntem Einkaufspreis */
  costedRevenue: number;
  cost: number;
  profit: number;
  /** Rohertrag in Prozent vom Umsatz mit EK, eine Nachkommastelle; null ohne Umsatz */
  margin: number | null;
}

export function marginPercent(profit: number, revenue: number): number | null {
  if (revenue <= 0) return null;
  return Math.round((profit / revenue) * 1000) / 10;
}

export function sumMargin(lines: MarginLine[]): MarginTotals {
  let revenue = 0;
  let costedRevenue = 0;
  let cost = 0;
  for (const l of lines) {
    revenue += l.revenue;
    if (l.cost === null) continue;
    costedRevenue += l.revenue;
    cost += l.cost;
  }
  const profit = costedRevenue - cost;
  return { revenue, costedRevenue, cost, profit, margin: marginPercent(profit, costedRevenue) };
}

/** Veränderung in Prozent zum Vorzeitraum, eine Nachkommastelle; null ohne Vergleichswert */
export function changePercent(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Anzahl Tage eines Zeitraums einschließlich beider Enden */
export function periodDays(p: Period): number {
  return Math.round((ms(p.to) - ms(p.from)) / DAY) + 1;
}

/** Der gleich lange Zeitraum direkt davor */
export function previousPeriod(p: Period): Period {
  const days = periodDays(p);
  return { from: iso(ms(p.from) - days * DAY), to: iso(ms(p.from) - DAY) };
}

/** Die letzten `days` Tage bis einschließlich `today` (ISO, Berlin) */
export function lastDays(today: string, days: number): Period {
  return { from: iso(ms(today) - (days - 1) * DAY), to: today };
}

/** Prüft einen frei gewählten Zeitraum; null = in Ordnung */
export function marginPeriodError(p: Period): string | null {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(p.from) || !re.test(p.to) || Number.isNaN(ms(p.from)) || Number.isNaN(ms(p.to)))
    return "Bitte zwei gültige Tage angeben.";
  if (iso(ms(p.from)) !== p.from || iso(ms(p.to)) !== p.to)
    return "Bitte zwei gültige Tage angeben.";
  if (ms(p.to) < ms(p.from)) return "Der Zeitraum endet vor seinem Beginn.";
  if (periodDays(p) > 731) return "Höchstens zwei Jahre auf einmal.";
  return null;
}
