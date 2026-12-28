import { formatPrice } from "./catalog-rules.js";

/*
 * Preisvorschläge (KI Automat Sprint 8) als reine Funktionen. Len, 28.12.: nach Reichweite senken
 * oder erhöhen, Grenzen als Standard und je Kategorie, auf ,x9 runden, im Shop nur der neue Preis
 * (keine Rabattwerbung). Feste Regeln: nie unter die Mindestmarge, höchstens 10 % je Schritt,
 * Mindestabstand zwischen Änderungen, ohne Einkaufspreis kein Vorschlag, laufendes MHD-Angebot
 * → kein Vorschlag. Die KI ist nicht beteiligt.
 */

/** Höchstens so viel Prozent Änderung je Schritt – fest, auch wenn die Regel mehr wollte */
export const MAX_PRICE_STEP = 10;
/** Unter so vielen Tagen Verkaufsdaten zählt die Reichweite nicht (wie im Bestellvorschlag) */
export const PRICE_MIN_SALES_DAYS = 28;
/** Rückgängig geht so lange nach der Freigabe */
export const PRICE_UNDO_DAYS = 30;

export interface PriceRuleValues {
  minMarginPercent: number;
  stepPercent: number;
  minGapDays: number;
  lowerCoverageDays: number;
  idleDays: number;
  raiseBufferDays: number;
  raiseMinSales: number;
}

export const DEFAULT_PRICE_RULE: PriceRuleValues = {
  minMarginPercent: 30,
  stepPercent: 5,
  minGapDays: 14,
  lowerCoverageDays: 90,
  idleDays: 60,
  raiseBufferDays: 14,
  raiseMinSales: 10,
};

/** Grenzen der Felder (wie der Check in Migration 0132) */
export const PRICE_RULE_LIMITS: Record<keyof PriceRuleValues, [number, number]> = {
  minMarginPercent: [0, 90],
  stepPercent: [1, MAX_PRICE_STEP],
  minGapDays: [1, 365],
  lowerCoverageDays: [14, 730],
  idleDays: [14, 365],
  raiseBufferDays: [0, 90],
  raiseMinSales: [1, 10_000],
};

export const PRICE_RULE_LABELS: Record<keyof PriceRuleValues, string> = {
  minMarginPercent: "Mindestmarge (%)",
  stepPercent: "Änderung je Schritt (%)",
  minGapDays: "Mindestabstand (Tage)",
  lowerCoverageDays: "Senken ab Reichweite (Tage)",
  idleDays: "Senken nach Tagen ohne Verkauf",
  raiseBufferDays: "Erhöhen unter Lieferzeit plus (Tage)",
  raiseMinSales: "Erhöhen ab Verkäufen in 90 Tagen",
};

/** Fehlertext oder null */
export function priceRuleProblem(rule: PriceRuleValues): string | null {
  for (const key of Object.keys(PRICE_RULE_LIMITS) as (keyof PriceRuleValues)[]) {
    const [min, max] = PRICE_RULE_LIMITS[key];
    const value = rule[key];
    if (!Number.isInteger(value) || value < min || value > max)
      return `${PRICE_RULE_LABELS[key]}: ganze Zahl von ${min} bis ${max}.`;
  }
  return null;
}

/** Nettopreis in Cent (gerundet) aus Brutto und Steuersatz */
export function netPrice(gross: number, taxRate: number): number {
  return Math.round((gross * 100) / (100 + taxRate));
}

/** Marge in Prozent vom Nettopreis; null ohne Preis */
export function marginPercent(gross: number, taxRate: number, cost: number): number | null {
  const net = (gross * 100) / (100 + taxRate);
  if (net <= 0) return null;
  return ((net - cost) / net) * 100;
}

/** Kleinster Bruttopreis, der die Mindestmarge hält */
export function minMarginPrice(cost: number, taxRate: number, minMargin: number): number {
  if (minMargin >= 100) return Number.POSITIVE_INFINITY;
  return Math.ceil(((cost / (1 - minMargin / 100)) * (100 + taxRate)) / 100);
}

/** Größter Preis ≤ `cents`, der auf 9 endet (4,74 → 4,69) */
export function floorX9(cents: number): number {
  return Math.floor((cents - 9) / 10) * 10 + 9;
}

/** Kleinster Preis ≥ `cents`, der auf 9 endet (5,24 → 5,29) */
export function ceilX9(cents: number): number {
  return Math.ceil((cents - 9) / 10) * 10 + 9;
}

export interface PriceInput {
  priceGross: number;
  taxRate: number;
  /** EK netto in Cent (Hauptlieferant); null = unbekannt */
  purchasePrice: number | null;
  onHand: number;
  /** Verkauft in `windowDays` Tagen (ohne Abo und ohne MHD-Angebot) */
  sold: number;
  windowDays: number;
  /** Tage seit dem letzten Verkauf (ohne Abo); null = nie verkauft */
  daysSinceSale: number | null;
  /** Tage seit der ersten Lagerbuchung; null = keine */
  ageDays: number | null;
  /** Lieferzeit des Hauptlieferanten; null = 0 */
  leadTimeDays: number | null;
  /** Tage seit der letzten echten Preisänderung; null = nie geändert */
  daysSinceChange: number | null;
  /** Laufendes MHD-Angebot für die Variante */
  hasOffer: boolean;
  rule: PriceRuleValues;
}

export type PriceSkip = "no_cost" | "offer" | "gap" | "none";

export type PriceVerdict =
  | { kind: "skip"; reason: PriceSkip }
  | {
      kind: "suggest";
      direction: "lower" | "raise";
      /** „Reicht länger als 90 Tage“ usw. – kurz, für die Zeile */
      why: string;
      newPrice: number;
      marginOld: number | null;
      marginNew: number | null;
      /** Reichweite in Tagen; null = kein Abverkauf */
      coverageDays: number | null;
      steps: string[];
    };

const pct = (value: number) => `${Math.round(value).toLocaleString("de-DE")} %`;
const perDay = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

/**
 * Preisvorschlag für eine Variante. Reihenfolge: unter Mindestmarge → erhöhen; knapp und gefragt →
 * erhöhen; Ladenhüter (Reichweite zu lang oder lange nichts verkauft) → senken.
 */
export function priceSuggestion(input: PriceInput): PriceVerdict {
  const { rule, priceGross: old, taxRate } = input;
  if (input.hasOffer) return { kind: "skip", reason: "offer" };
  if (input.purchasePrice === null) return { kind: "skip", reason: "no_cost" };
  if (input.daysSinceChange !== null && input.daysSinceChange < rule.minGapDays)
    return { kind: "skip", reason: "gap" };
  if (old <= 0) return { kind: "skip", reason: "none" };
  const cost = input.purchasePrice;
  const step = Math.min(rule.stepPercent, MAX_PRICE_STEP);
  const maxDelta = (old * MAX_PRICE_STEP) / 100;
  const lowData = input.ageDays === null || input.ageDays < PRICE_MIN_SALES_DAYS;
  const rate = input.windowDays > 0 ? Math.max(0, input.sold) / input.windowDays : 0;
  const coverage = rate > 0 ? Math.max(0, input.onHand) / rate : null;
  const marginOld = marginPercent(old, taxRate, cost);
  const floor = minMarginPrice(cost, taxRate, rule.minMarginPercent);
  const lead = Math.max(0, input.leadTimeDays ?? 0);

  const steps: string[] = [
    `Preis ${formatPrice(old)} brutto (${taxRate} % MwSt.) = ${formatPrice(netPrice(old, taxRate))} netto, EK ${formatPrice(cost)} → Marge ${marginOld === null ? "–" : pct(marginOld)}`,
    lowData
      ? `Weniger als ${PRICE_MIN_SALES_DAYS} Tage Verkaufsdaten – Reichweite zählt noch nicht`
      : `Abverkauf: ${input.sold} in ${input.windowDays} Tagen = ${perDay(rate)} pro Tag; Bestand ${Math.max(0, input.onHand)} reicht ${coverage === null ? "ohne Abverkauf unbegrenzt" : `${Math.round(coverage)} Tage`}`,
  ];

  const result = (direction: "lower" | "raise", why: string, newPrice: number): PriceVerdict => {
    const marginNew = marginPercent(newPrice, taxRate, cost);
    steps.push(
      `Neuer Preis ${formatPrice(newPrice)} (${direction === "lower" ? "−" : "+"}${pct((Math.abs(newPrice - old) / old) * 100)}), Marge ${marginNew === null ? "–" : pct(marginNew)}`,
    );
    return {
      kind: "suggest",
      direction,
      why,
      newPrice,
      marginOld,
      marginNew,
      coverageDays: coverage === null ? null : Math.round(coverage),
      steps,
    };
  };

  // 1. Unter der Mindestmarge (z. B. nach einer EK-Erhöhung): hoch auf die Mindestmarge, höchstens 10 %
  if (old < floor) {
    let candidate = ceilX9(floor);
    steps.push(
      `Mindestmarge ${rule.minMarginPercent} %: mindestens ${formatPrice(floor)} → gerundet ${formatPrice(candidate)}`,
    );
    if (candidate - old > maxDelta) {
      candidate = floorX9(Math.floor(old + maxDelta));
      steps.push(
        `Höchstens ${MAX_PRICE_STEP} % je Schritt → ${formatPrice(candidate)}, noch unter der Mindestmarge`,
      );
    }
    if (candidate <= old) return { kind: "skip", reason: "none" };
    return result("raise", `Unter der Mindestmarge von ${rule.minMarginPercent} %`, candidate);
  }

  // 2. Knapp und gefragt: erhöhen
  if (
    !lowData &&
    coverage !== null &&
    input.sold >= rule.raiseMinSales &&
    coverage < lead + rule.raiseBufferDays
  ) {
    const target = Math.round((old * (100 + step)) / 100);
    let candidate = ceilX9(target);
    steps.push(
      `Reicht kürzer als ${lead} Tage Lieferzeit + ${rule.raiseBufferDays} Tage bei ${input.sold} Verkäufen → erhöhen um ${step} %: ${formatPrice(target)} → gerundet ${formatPrice(candidate)}`,
    );
    if (candidate - old > maxDelta) {
      candidate = floorX9(target);
      steps.push(`Höchstens ${MAX_PRICE_STEP} % je Schritt → ${formatPrice(candidate)}`);
    }
    if (candidate <= old) return { kind: "skip", reason: "none" };
    return result(
      "raise",
      `Reicht nur noch ${Math.round(coverage)} Tage, gefragt (${input.sold} in ${input.windowDays} Tagen)`,
      candidate,
    );
  }

  // 3. Ladenhüter: senken
  const idle =
    input.onHand > 0 &&
    (input.daysSinceSale === null || input.daysSinceSale >= rule.idleDays) &&
    input.ageDays !== null &&
    input.ageDays >= rule.idleDays;
  const slow =
    !lowData && input.onHand > 0 && coverage !== null && coverage > rule.lowerCoverageDays;
  if (idle || slow) {
    const target = Math.round((old * (100 - step)) / 100);
    let candidate = floorX9(target);
    const because = idle
      ? `${rule.idleDays} Tage ohne Verkauf`
      : `Reicht länger als ${rule.lowerCoverageDays} Tage`;
    steps.push(
      `${because} → senken um ${step} %: ${formatPrice(target)} → gerundet ${formatPrice(candidate)}`,
    );
    if (old - candidate > maxDelta) {
      candidate = ceilX9(target);
      steps.push(`Höchstens ${MAX_PRICE_STEP} % je Schritt → ${formatPrice(candidate)}`);
    }
    const floorRounded = ceilX9(floor);
    if (candidate < floorRounded) {
      candidate = floorRounded;
      steps.push(
        `Mindestmarge ${rule.minMarginPercent} %: nicht unter ${formatPrice(floor)} → ${formatPrice(candidate)}`,
      );
    }
    if (candidate >= old) return { kind: "skip", reason: "none" };
    return result(
      "lower",
      idle ? `${rule.idleDays} Tage ohne Verkauf` : `Bestand reicht ${Math.round(coverage!)} Tage`,
      candidate,
    );
  }
  return { kind: "skip", reason: "none" };
}

export const PRICE_SKIP_LABELS: Record<Exclude<PriceSkip, "none">, string> = {
  no_cost: "ohne Einkaufspreis",
  offer: "mit laufendem MHD-Angebot",
  gap: "kürzlich geändert",
};
