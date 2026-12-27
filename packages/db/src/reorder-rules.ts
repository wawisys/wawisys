/*
 * Bestellvorschlag aus Abverkauf und Abo-Prognose (Sprint K3) als reine Funktionen. Bedarf =
 * täglicher Abverkauf × Tage + Abo-Lieferungen in dieser Zeit. Nachbestellt wird, sobald Bestand
 * plus Bestelltes nicht mehr bis zum Eintreffen der Ware reicht (Mindestbestand als Puffer), und
 * zwar so viel, dass es danach noch die Reichweite lang hält – mindestens bis „Auffüllen bis“.
 */

/** Abverkauf aus so vielen Tagen (Len, 26.12.) */
export const SALES_WINDOW_DAYS = 90;
/** Neue Artikel: höchstens so kurz rechnen, damit drei Verkäufe am ersten Tag nicht explodieren */
export const MIN_WINDOW_DAYS = 14;
/** Reichweite nach dem Eintreffen der Ware in Tagen; Standard 4 Wochen */
export const COVERAGE_CHOICES = [14, 28, 56, 84] as const;
export const DEFAULT_COVERAGE_DAYS = 28;

/** Tage, über die der Abverkauf gemittelt wird: seit der ersten Lagerbuchung, 14–90 */
export function salesWindowDays(firstMovement: Date | null, now: Date): number {
  if (!firstMovement) return SALES_WINDOW_DAYS;
  const age = Math.ceil((now.getTime() - firstMovement.getTime()) / 86_400_000);
  return Math.min(SALES_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, age));
}

export interface ReorderInput {
  onHand: number;
  onOrder: number;
  /** Mindestbestand (Puffer); null = keiner */
  minStock: number | null;
  /** „Auffüllen bis“; null = keiner */
  targetStock: number | null;
  /** Mindestmenge bzw. Packungsgröße des Lieferanten */
  minQuantity: number;
  /** Verkauft im Zeitraum (ohne Abo-Lieferungen) */
  sold: number;
  windowDays: number;
  /** Lieferzeit des Lieferanten in Tagen; null = 0 */
  leadTimeDays: number | null;
  coverageDays: number;
  /** Abo-Bedarf bis zum Eintreffen der Ware */
  subscriptionLead: number;
  /** Abo-Bedarf bis zum Ende der Reichweite (inklusive `subscriptionLead`) */
  subscriptionTotal: number;
  /** Saisonfaktor aus dem Vorjahr (K7); fehlt er, zählt der Abverkauf unverändert */
  seasonFactor?: number | null;
}

export interface ReorderPlan {
  /** Vorschlagsmenge; 0 = nichts bestellen */
  quantity: number;
  /** Bedarf bis zum Eintreffen der Ware (gerundet) */
  leadDemand: number;
  /** Bedarf bis zum Ende der Reichweite (gerundet) */
  demand: number;
}

export function reorderPlan(input: ReorderInput): ReorderPlan {
  const base = input.windowDays > 0 ? Math.max(0, input.sold) / input.windowDays : 0;
  const rate = base * (input.seasonFactor ?? 1);
  const lead = Math.max(0, input.leadTimeDays ?? 0);
  const leadDemand = Math.ceil(rate * lead + input.subscriptionLead);
  const demand = Math.ceil(rate * (lead + input.coverageDays) + input.subscriptionTotal);
  const min = input.minStock ?? 0;
  const available = Math.max(0, input.onHand) + input.onOrder;
  // Ohne Bedarf und ohne Mindestbestand nichts; ohne Bedarf gilt die alte Regel (K1)
  if (demand === 0 && input.minStock === null) return { quantity: 0, leadDemand, demand };
  const reorderPoint = min + leadDemand;
  if (available > reorderPoint) return { quantity: 0, leadDemand, demand };
  const target =
    demand === 0
      ? (input.targetStock ?? Math.max(min * 2, min + 1))
      : Math.max(input.targetStock ?? 0, min + demand);
  // Wie in K1: unter dem Bestellpunkt mindestens ein Stück, auch wenn „Auffüllen bis“ niedriger ist
  const needed = Math.max(target - available, 1);
  return { quantity: Math.max(needed, input.minQuantity), leadDemand, demand };
}

/*
 * Saison aus dem Vorjahr (Sprint K7, Len 27.12.): Wie verhielt sich der Abverkauf vor einem Jahr
 * im kommenden Zeitraum (Lieferzeit + Reichweite) zu den 90 Tagen davor? Der aktuelle Abverkauf
 * wird mit diesem Verhältnis multipliziert – so zählt Wachstum mit. Erst ab 10 Verkäufen im
 * Vergleichszeitraum, begrenzt auf das 0,5- bis 3-Fache, auf eine Nachkommastelle gerundet.
 */
export const MIN_SEASON_SALES = 10;
export const SEASON_MIN = 0.5;
export const SEASON_MAX = 3;
export const YEAR_DAYS = 365;

export function seasonFactor(input: {
  /** Verkauft vor einem Jahr in den `baseDays` Tagen vor dem heutigen Tag */
  base: number;
  baseDays: number;
  /** Verkauft vor einem Jahr in den `upcomingDays` Tagen ab dem heutigen Tag */
  upcoming: number;
  upcomingDays: number;
}): number | null {
  if (input.base < MIN_SEASON_SALES || input.baseDays <= 0 || input.upcomingDays <= 0) return null;
  const ratio = input.upcoming / input.upcomingDays / (input.base / input.baseDays);
  const clamped = Math.min(SEASON_MAX, Math.max(SEASON_MIN, ratio));
  return Math.round(clamped * 10) / 10;
}

/** „×1,8“ */
export function seasonLabel(factor: number): string {
  return `×${factor.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

/** „2,8 pro Woche“ */
export function perWeek(sold: number, windowDays: number): string {
  const value = windowDays > 0 ? (sold / windowDays) * 7 : 0;
  return `${value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} pro Woche`;
}

export function coverageLabel(days: number): string {
  return days % 7 === 0 ? `${days / 7} Wochen` : `${days} Tage`;
}
