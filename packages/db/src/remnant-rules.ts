import { formatPrice } from "./catalog-rules.js";
import { MAX_OFFER_PERCENT, offerPrice } from "./offer-rules.js";

/*
 * Restbestand (KI Automat, Len 29./30.12.): Haken „Restbestand für KI Automat“ und Prozent je
 * Artikel. Der Automat senkt den Preis dauerhaft und bewirbt ihn eine Woche mit Banner und Mail.
 * Seit Sprint M15 findet er Ladenhüter auch selbst und läuft jede Woche neben dem MHD-Angebot.
 *
 * Anders als beim MHD gilt keine Ausnahme der Preisangabenverordnung: Wer mit der Senkung wirbt,
 * nennt den niedrigsten Preis der letzten 30 Tage, und der Rabatt rechnet sich von diesem Preis
 * (PAngV § 11 Abs. 1 und 3). Ohne Preisverlauf zählt der aktuelle Preis.
 */

export const REMNANT_DEFAULT_PERCENT = 30;
export const REMNANT_MAX_PERCENT = MAX_OFFER_PERCENT;
/** So lange nennt der Shop nach der Senkung den früheren Tiefstpreis */
export const REMNANT_NOTE_DAYS = 30;

/** Bezugspreis: niedrigster Preis der letzten 30 Tage, höchstens der aktuelle */
export function remnantReference(current: number, lowest30: number | undefined): number {
  return lowest30 === undefined ? current : Math.min(current, lowest30);
}

/** Neuer Preis: Bezugspreis minus Prozent, auf volle Cent abgerundet */
export function remnantPrice(current: number, lowest30: number | undefined, percent: number) {
  return offerPrice(remnantReference(current, lowest30), percent);
}

/** Rabatt in vollen Prozent, wie er sich aus Bezugspreis und Preis ergibt (abgerundet) */
export function remnantPercentOf(reference: number, price: number): number {
  if (reference <= 0 || price >= reference) return 0;
  return Math.floor(((reference - price) * 100) / reference);
}

/** Pflichttext an Preis, Banner und Mail */
export function remnantReason(percent: number, reference: number): string {
  return `Restposten: ${percent} % günstiger als der niedrigste Preis der letzten 30 Tage (${formatPrice(reference)})`;
}

/* ---------- Restposten automatisch erkennen (Sprint M15, Len 30.12.) ---------- */

/** Vorgaben: 90 Tage ohne Verkauf oder Bestand für mehr als 6 Monate */
export const SLOW_MOVER_DEFAULT_DAYS = 90;
export const SLOW_MOVER_DEFAULT_MONTHS = 6;
export const SLOW_MOVER_DAYS = { min: 30, max: 365 } as const;
export const SLOW_MOVER_MONTHS = { min: 1, max: 24 } as const;
/** Tage je Monat für die Reichweite */
const MONTH_DAYS = 30;

export interface SlowMoverInput {
  /** Stück im Shop */
  onHand: number;
  /** Verkauft im Fenster (ohne Abo-Lieferungen und MHD-Angebote) */
  sold: number;
  /** Länge des Fensters in Tagen (bei neuen Artikeln kürzer) */
  windowDays: number;
  /** Tage seit dem letzten Verkauf; null = noch nie verkauft */
  daysSinceSale: number | null;
  /** Tage seit der ersten Lagerbuchung; null = keine */
  ageDays: number | null;
  /** Abo-Bedarf in den nächsten `months` Monaten (Stück) */
  subscriptionNeed: number;
}

export interface SlowMoverLimits {
  days: number;
  months: number;
}

/**
 * Grund, warum ein Artikel als Restposten gilt – oder null. Neue Artikel (kürzer im Lager als
 * `days`) und Artikel mit Abo-Bedarf über dem Bestand gelten nie als Ladenhüter.
 */
export function slowMoverReason(input: SlowMoverInput, limits: SlowMoverLimits): string | null {
  const { onHand, sold, windowDays, daysSinceSale, ageDays, subscriptionNeed } = input;
  if (onHand <= 0 || ageDays === null || ageDays < limits.days) return null;
  if (subscriptionNeed >= onHand) return null;
  if (subscriptionNeed === 0) {
    if (daysSinceSale === null) return `seit ${ageDays} Tagen im Lager, noch nie verkauft`;
    if (daysSinceSale >= limits.days) return `seit ${daysSinceSale} Tagen kein Verkauf`;
  }
  const daily =
    Math.max(0, sold) / Math.max(1, windowDays) + subscriptionNeed / (limits.months * MONTH_DAYS);
  if (daily <= 0) return null;
  const months = onHand / daily / MONTH_DAYS;
  if (months <= limits.months) return null;
  return months >= 100
    ? "Bestand reicht über 100 Monate"
    : `Bestand reicht ${Math.floor(months)} Monate`;
}

/** Prüft Tage und Monate der Erkennung; deutsche Meldung oder null */
export function slowMoverLimitsProblem(limits: SlowMoverLimits): string | null {
  const { days, months } = limits;
  if (!Number.isInteger(days) || days < SLOW_MOVER_DAYS.min || days > SLOW_MOVER_DAYS.max)
    return `Tage ohne Verkauf: ${SLOW_MOVER_DAYS.min} bis ${SLOW_MOVER_DAYS.max}.`;
  if (!Number.isInteger(months) || months < SLOW_MOVER_MONTHS.min || months > SLOW_MOVER_MONTHS.max)
    return `Reichweite in Monaten: ${SLOW_MOVER_MONTHS.min} bis ${SLOW_MOVER_MONTHS.max}.`;
  return null;
}
