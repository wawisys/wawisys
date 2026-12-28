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
/**
 * Weniger Verkaufstage: kein Abverkauf im Vorschlag, nur Mindestbestand und Abos, gekennzeichnet
 * (KI Automat Sprint 7, Len 28.12.)
 */
export const MIN_SALES_DAYS = 28;
/** Haltbarkeit aus Erfahrung: Mittel der letzten so vielen Wareneingänge mit MHD */
export const SHELF_LIFE_SAMPLES = 5;
/** Reichweite nach dem Eintreffen der Ware in Tagen; Standard 4 Wochen */
export const COVERAGE_CHOICES = [14, 28, 56, 84] as const;
export const DEFAULT_COVERAGE_DAYS = 28;

/** Artikel kürzer als 28 Tage im Lager: zu wenig Verkaufsdaten */
export function lowSalesData(firstMovement: Date | null, now: Date): boolean {
  if (!firstMovement) return false;
  return now.getTime() - firstMovement.getTime() < MIN_SALES_DAYS * 86_400_000;
}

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
  /** Weniger als 28 Tage Verkaufsdaten: Abverkauf zählt nicht (Sprint 7) */
  lowData?: boolean;
  /** Haltbarkeit bei Lieferung in Tagen; null = keine MHD-Obergrenze (Sprint 7) */
  shelfLifeDays?: number | null;
  /** Abo-Bedarf vom Eintreffen der Ware bis zum MHD der neuen Charge */
  subscriptionShelf?: number;
}

export interface ReorderPlan {
  /** Vorschlagsmenge; 0 = nichts bestellen */
  quantity: number;
  /** Bedarf bis zum Eintreffen der Ware (gerundet) */
  leadDemand: number;
  /** Bedarf bis zum Ende der Reichweite (gerundet) */
  demand: number;
  /** Abverkauf je Tag, mit Saison; 0 bei wenig Daten */
  rate: number;
  /** Bestand + bestellt */
  available: number;
  /** Meldebestand: Mindestbestand + Bedarf bis zum Eintreffen */
  reorderPoint: number;
  /** Auffüllen bis (nur wenn bestellt wird) */
  target: number;
  /** Menge vor MHD-Obergrenze und Mindestmenge */
  needed: number;
  /** Vor dem MHD verkaufbar (ohne Restbestand beim Eintreffen); null = keine Obergrenze */
  cap: number | null;
  /** Die Mindestmenge liegt über dem, was vor dem MHD verkauft werden kann */
  overCap: boolean;
}

export function reorderPlan(input: ReorderInput): ReorderPlan {
  const base =
    input.windowDays > 0 && !input.lowData ? Math.max(0, input.sold) / input.windowDays : 0;
  const rate = base * (input.seasonFactor ?? 1);
  const lead = Math.max(0, input.leadTimeDays ?? 0);
  const leadDemand = Math.ceil(rate * lead + input.subscriptionLead);
  const demand = Math.ceil(rate * (lead + input.coverageDays) + input.subscriptionTotal);
  const min = input.minStock ?? 0;
  const available = Math.max(0, input.onHand) + input.onOrder;
  const reorderPoint = min + leadDemand;
  const none = {
    quantity: 0,
    leadDemand,
    demand,
    rate,
    available,
    reorderPoint,
    target: 0,
    needed: 0,
    cap: null,
    overCap: false,
  };
  // Ohne Bedarf und ohne Mindestbestand nichts; ohne Bedarf gilt die alte Regel (K1)
  if (demand === 0 && input.minStock === null) return none;
  if (available > reorderPoint) return none;
  const target =
    demand === 0
      ? (input.targetStock ?? Math.max(min * 2, min + 1))
      : Math.max(input.targetStock ?? 0, min + demand);
  // Wie in K1: unter dem Bestellpunkt mindestens ein Stück, auch wenn „Auffüllen bis“ niedriger ist
  const needed = Math.max(target - available, 1);
  // MHD-Obergrenze (Sprint 7): nur so viel, wie zwischen Eintreffen und MHD verkauft wird – nach dem
  // Rest, der beim Eintreffen noch da ist. Ohne bekannten Abverkauf keine Grenze.
  let cap: number | null = null;
  if (input.shelfLifeDays && (rate > 0 || (input.subscriptionShelf ?? 0) > 0)) {
    const leftover = Math.max(0, available - leadDemand);
    const sellable = Math.floor(rate * input.shelfLifeDays + (input.subscriptionShelf ?? 0));
    cap = Math.max(0, sellable - leftover);
  }
  const wanted = cap === null ? needed : Math.min(needed, cap);
  if (wanted === 0) return { ...none, target, needed, cap };
  const quantity = Math.max(wanted, input.minQuantity);
  return {
    quantity,
    leadDemand,
    demand,
    rate,
    available,
    reorderPoint,
    target,
    needed,
    cap,
    overCap: cap !== null && input.minQuantity > cap,
  };
}

/** „0,6“ – Stück je Tag, eine Nachkommastelle */
function dayRate(rate: number): string {
  return rate.toLocaleString("de-DE", { maximumFractionDigits: 1 });
}

/**
 * Rechnung zum Vorschlag Schritt für Schritt (Sprint 7, Len 28.12.: keine KI, nachrechenbar).
 * Gerundet wird nach oben (Bedarf) bzw. unten (verkaufbar vor dem MHD).
 */
export function reorderSteps(
  input: ReorderInput & {
    /** Aus dem Abverkauf herausgerechnete Verkäufe im MHD-Angebot */
    offerSold?: number;
    shelfLifeSource?: "field" | "experience" | null;
  },
  plan: ReorderPlan,
): string[] {
  const steps: string[] = [];
  const lead = Math.max(0, input.leadTimeDays ?? 0);
  const min = input.minStock ?? 0;
  if (input.lowData) {
    steps.push(
      `Weniger als ${MIN_SALES_DAYS} Tage Verkaufsdaten: Abverkauf zählt noch nicht, nur Mindestbestand und Abos.`,
    );
  } else {
    const offer = input.offerSold ? `, ohne ${input.offerSold} im MHD-Angebot` : "";
    const season = input.seasonFactor ? ` × Saison ${seasonLabel(input.seasonFactor)}` : "";
    steps.push(
      `Abverkauf: ${input.sold} in ${input.windowDays} Tagen${offer}${season} = ${dayRate(plan.rate)} pro Tag`,
    );
  }
  const subLead = input.subscriptionLead ? ` + ${input.subscriptionLead} Abo` : "";
  steps.push(
    `Meldebestand: ${dayRate(plan.rate)} × ${lead} Tage Lieferzeit${subLead} = ${plan.leadDemand}, + ${min} Mindestbestand = ${plan.reorderPoint}`,
  );
  steps.push(
    `Verfügbar: ${Math.max(0, input.onHand)} Bestand + ${input.onOrder} bestellt = ${plan.available}${
      plan.available > plan.reorderPoint
        ? " – reicht"
        : ` – nicht mehr als ${plan.reorderPoint}, also bestellen`
    }`,
  );
  if (plan.target === 0) return steps;
  if (plan.demand === 0) {
    steps.push(`Auffüllen bis ${plan.target} → ${plan.needed} Stück`);
  } else {
    const subTotal = input.subscriptionTotal ? ` + ${input.subscriptionTotal} Abo` : "";
    const auto = min + plan.demand;
    const fill =
      input.targetStock !== null && input.targetStock > auto
        ? `, „Auffüllen bis“ ${input.targetStock}`
        : "";
    steps.push(
      `Bedarf bis ${lead + input.coverageDays} Tage: ${dayRate(plan.rate)} × ${lead + input.coverageDays}${subTotal} = ${plan.demand}, + ${min} Mindestbestand = ${auto}${fill} → ${plan.target} − ${plan.available} = ${plan.needed} Stück`,
    );
  }
  if (plan.cap !== null && input.shelfLifeDays) {
    const source =
      input.shelfLifeSource === "experience" ? " (aus den letzten Wareneingängen)" : "";
    const leftover = Math.max(0, plan.available - plan.leadDemand);
    const subShelf = input.subscriptionShelf ? ` + ${input.subscriptionShelf} Abo` : "";
    steps.push(
      `MHD-Obergrenze: haltbar ${input.shelfLifeDays} Tage${source}, ${dayRate(plan.rate)} × ${input.shelfLifeDays}${subShelf} − ${leftover} Rest beim Eintreffen = höchstens ${plan.cap}${
        plan.cap < plan.needed ? ` → ${plan.cap} Stück` : " – greift nicht"
      }`,
    );
  }
  const wanted = plan.cap === null ? plan.needed : Math.min(plan.needed, plan.cap);
  if (plan.quantity > wanted)
    steps.push(
      `Mindestmenge des Lieferanten ${input.minQuantity} → ${plan.quantity} Stück${
        plan.overCap ? " – mehr, als vor dem MHD verkauft wird" : ""
      }`,
    );
  return steps;
}

/** Haltbarkeit aus Erfahrung: Mittel der Tage von Eingang bis MHD, gerundet; leer = null */
export function averageShelfLife(days: number[]): number | null {
  const valid = days.filter((d) => Number.isFinite(d) && d > 0);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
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
