import { addDays, formatBestBefore } from "./batch-rules.js";

/*
 * Angebot je Charge (KI Automat Sprint 2) als reine Funktionen – laufen auch im Browser
 * (Export "@wawisys/db/offers"). Der Rabatt fällt in Stufen nach der Restlaufzeit bis zum MHD
 * (Len, 27.12.: 20 / 30 / 50 %). Das Angebot endet `endDays` Tage vor dem MHD, damit der Kunde
 * nach dem Versand noch genug Zeit hat (14 Tage beim Kunden + 3 Tage Versand).
 */

export interface OfferStep {
  percent: number;
  /** Gilt ab dieser Restlaufzeit in Tagen (≤); null = von Anfang an */
  daysLeft: number | null;
}

/** 20 % von Anfang an, 30 % ab 30 Tagen, 50 % ab 24 Tagen Restlaufzeit */
export const DEFAULT_OFFER_STEPS: OfferStep[] = [
  { percent: 20, daysLeft: null },
  { percent: 30, daysLeft: 30 },
  { percent: 50, daysLeft: 24 },
];

/** Letzter Verkaufstag: so viele Tage vor dem MHD */
export const DEFAULT_OFFER_END_DAYS = 17;

export const MAX_OFFER_PERCENT = 90;

/** Tage von `today` bis `bestBefore` (beides JJJJ-MM-TT); 0 = MHD ist heute */
export function daysLeft(bestBefore: string, today: string): number {
  return Math.round(
    (Date.parse(`${bestBefore}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000,
  );
}

/** Letzter Tag, an dem das Angebot verkauft wird */
export function lastSaleDay(bestBefore: string, endDays: number): string {
  return addDays(bestBefore, -endDays);
}

/** Prozent der Stufe, die bei dieser Restlaufzeit gilt (die stärkste, die schon erreicht ist) */
export function stepPercent(steps: OfferStep[], left: number): number {
  let percent = 0;
  for (const step of steps)
    if (step.daysLeft === null || left <= step.daysLeft) percent = Math.max(percent, step.percent);
  return percent;
}

/** Angebotspreis: Normalpreis minus Prozent, auf volle Cent abgerundet */
export function offerPrice(listPrice: number, percent: number): number {
  return Math.floor((listPrice * (100 - percent)) / 100);
}

/** Pflichttext beim Angebotspreis */
export function offerReason(percent: number, bestBefore: string): string {
  return `${percent} % günstiger, weil das MHD am ${formatBestBefore(bestBefore)} abläuft`;
}

/** Bezeichnung der Position in Bestellung, Rechnung und Packliste */
export function offerLabel(bestBefore: string): string {
  return `Angebot, MHD ${formatBestBefore(bestBefore)}`;
}

/**
 * Stufen prüfen: 1 bis 5, Prozent 1 bis 90, steigend je kürzer die Restlaufzeit, die erste ohne
 * Tage. Gibt die sortierten Stufen zurück oder eine deutsche Fehlermeldung.
 */
export function normalizeSteps(steps: OfferStep[], endDays: number): OfferStep[] | string {
  if (steps.length === 0 || steps.length > 5) return "Bitte 1 bis 5 Stufen angeben.";
  const sorted = [...steps].sort((a, b) => (b.daysLeft ?? Infinity) - (a.daysLeft ?? Infinity));
  if (sorted[0]!.daysLeft !== null) return "Die erste Stufe gilt von Anfang an (ohne Tage).";
  for (const [i, step] of sorted.entries()) {
    if (!Number.isInteger(step.percent) || step.percent < 1 || step.percent > MAX_OFFER_PERCENT)
      return `Rabatt je Stufe: 1 bis ${MAX_OFFER_PERCENT} %.`;
    if (i > 0) {
      if (step.daysLeft === null || !Number.isInteger(step.daysLeft))
        return "Ab der zweiten Stufe bitte die Tage Restlaufzeit angeben.";
      if (step.daysLeft <= endDays)
        return `Jede Stufe muss vor dem Angebotsende (${endDays} Tage vor MHD) beginnen.`;
      if (step.daysLeft === sorted[i - 1]!.daysLeft) return "Zwei Stufen mit denselben Tagen.";
      if (step.percent <= sorted[i - 1]!.percent)
        return "Je kürzer die Restlaufzeit, desto höher der Rabatt.";
    }
  }
  return sorted;
}
