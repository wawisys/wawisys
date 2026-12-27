/*
 * Zahlungserinnerungen bei Vorkasse (Phase O, Sprint O1) – reine Regeln. Stufen: erste
 * Erinnerung, optional eine letzte, optional danach automatisch stornieren. Fällig wird die
 * nächste Stufe nach ihrem Tag ab Bestellung, frühestens aber im Abstand der Einstellung nach der
 * vorigen Erinnerung – so bekommt eine alte Bestellung nicht alle Stufen in einer Stunde, wenn
 * die Erinnerungen erst später eingeschaltet werden.
 */

export interface ReminderSettings {
  enabled: boolean;
  firstDays: number;
  /** null = nur eine Erinnerung */
  secondDays: number | null;
  /** null = nie automatisch stornieren */
  cancelDays: number | null;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  firstDays: 7,
  secondDays: 14,
  cancelDays: 21,
};

export const REMINDER_LIMITS = { first: 60, second: 90, cancel: 120 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Eingaben prüfen – deutsche Meldung oder null */
export function checkReminderSettings(s: ReminderSettings): string | null {
  if (!Number.isInteger(s.firstDays) || s.firstDays < 1 || s.firstDays > REMINDER_LIMITS.first)
    return `Erste Erinnerung: 1 bis ${REMINDER_LIMITS.first} Tage nach der Bestellung.`;
  if (s.secondDays !== null) {
    if (!Number.isInteger(s.secondDays) || s.secondDays > REMINDER_LIMITS.second)
      return `Letzte Erinnerung: höchstens ${REMINDER_LIMITS.second} Tage nach der Bestellung.`;
    if (s.secondDays <= s.firstDays) return "Die letzte Erinnerung muss nach der ersten kommen.";
  }
  if (s.cancelDays !== null) {
    if (!Number.isInteger(s.cancelDays) || s.cancelDays > REMINDER_LIMITS.cancel)
      return `Stornieren: höchstens ${REMINDER_LIMITS.cancel} Tage nach der Bestellung.`;
    if (s.cancelDays <= (s.secondDays ?? s.firstDays))
      return "Storniert wird erst nach der letzten Erinnerung.";
  }
  return null;
}

/** Wie viele Erinnerungen es insgesamt gibt (1 oder 2) */
export const reminderCount = (s: ReminderSettings) => (s.secondDays === null ? 1 : 2);

/** Tag der Stufe ab Bestellung: 0 = erste Erinnerung, 1 = letzte, 2 = Storno */
function stageDay(s: ReminderSettings, stage: number): number | null {
  if (stage === 0) return s.firstDays;
  if (stage === 1 && s.secondDays !== null) return s.secondDays;
  return s.cancelDays;
}

export type ReminderStep = { kind: "remind"; last: boolean } | { kind: "cancel" } | null;

/**
 * Nächster fälliger Schritt einer offenen Vorkasse-Bestellung. `sent` zählt auch Erinnerungen
 * von Hand mit; sind alle verschickt, kommt nur noch das Storno (falls eingestellt).
 */
export function nextReminderStep(
  s: ReminderSettings,
  order: { createdAt: Date; sent: number; remindedAt: Date | null },
  now: Date,
): ReminderStep {
  if (!s.enabled) return null;
  const total = reminderCount(s);
  const stage = Math.min(order.sent, total);
  const isCancel = stage === total;
  const day = isCancel ? s.cancelDays : stageDay(s, stage);
  if (day === null) return null;
  if (now.getTime() - order.createdAt.getTime() < day * DAY_MS) return null;
  if (stage > 0 && order.remindedAt) {
    const previousDay = stageDay(s, stage - 1)!;
    if (now.getTime() - order.remindedAt.getTime() < (day - previousDay) * DAY_MS) return null;
  }
  return isCancel ? { kind: "cancel" } : { kind: "remind", last: stage === total - 1 };
}

/**
 * Storno-Termin, den die letzte Erinnerung nennt: Abstand zwischen letzter Erinnerung und Storno
 * ab dem Versand dieser Erinnerung. null, wenn nicht automatisch storniert wird.
 */
export function cancelDeadline(s: ReminderSettings, remindedAt: Date): Date | null {
  if (!s.enabled || s.cancelDays === null) return null;
  const last = s.secondDays ?? s.firstDays;
  return new Date(remindedAt.getTime() + (s.cancelDays - last) * DAY_MS);
}

/*
 * Kauf auf Rechnung mit Mahnwesen (Phase O, Sprint O2) – reine Regeln. Fällig ist eine Rechnung
 * Zahlungsziel-Tage nach dem Versand. Stufe 1 (Zahlungserinnerung, ohne Gebühr) kommt
 * `firstDays` nach Fälligkeit, jede weitere Stufe nach der Zahlungsfrist der vorigen und kostet
 * die Mahngebühr. Nach der letzten Stufe geht nichts mehr automatisch raus – die Ware ist ja
 * schon beim Kunden; das Weitere (Mahnbescheid, Inkasso) entscheidet der Händler.
 */

export interface InvoiceSettings {
  /** Zahlart „Rechnung“ für freigegebene Kunden anbieten */
  enabled: boolean;
  /** Standard-Zahlungsziel in Tagen ab Versand */
  termDays: number;
  autoDunning: boolean;
  /** 1–3 Stufen */
  levels: number;
  firstDays: number;
  intervalDays: number;
  /** Mahngebühr in Cent ab Stufe 2 */
  fee: number;
  /** Verzugszinsen berechnen (O3) */
  interestEnabled: boolean;
  /** Basiszinssatz in Hundertstel Prozent (127 = 1,27 %); null = nicht eingetragen */
  baseRate: number | null;
}

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  enabled: false,
  termDays: 14,
  autoDunning: false,
  levels: 3,
  firstDays: 7,
  intervalDays: 10,
  fee: 250,
  interestEnabled: false,
  baseRate: null,
};

export const INVOICE_LIMITS = {
  term: 120,
  first: 60,
  intervalMin: 3,
  intervalMax: 30,
  /** 40 € – die Verzugspauschale unter Unternehmen (§ 288 Abs. 5 BGB) */
  fee: 4000,
} as const;

const isInt = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** Eingaben prüfen – deutsche Meldung oder null */
export function checkInvoiceSettings(s: InvoiceSettings): string | null {
  if (!isInt(s.termDays, 0, INVOICE_LIMITS.term))
    return `Zahlungsziel: 0 bis ${INVOICE_LIMITS.term} Tage.`;
  if (!isInt(s.levels, 1, 3)) return "Mahnstufen: 1 bis 3.";
  if (!isInt(s.firstDays, 1, INVOICE_LIMITS.first))
    return `Zahlungserinnerung: 1 bis ${INVOICE_LIMITS.first} Tage nach Fälligkeit.`;
  if (!isInt(s.intervalDays, INVOICE_LIMITS.intervalMin, INVOICE_LIMITS.intervalMax))
    return `Zahlungsfrist je Mahnung: ${INVOICE_LIMITS.intervalMin} bis ${INVOICE_LIMITS.intervalMax} Tage.`;
  if (!isInt(s.fee, 0, INVOICE_LIMITS.fee)) return "Mahngebühr: 0 bis 40,00 €.";
  if (s.baseRate !== null && !isInt(s.baseRate, -1000, 1000))
    return "Basiszinssatz: −10,00 bis 10,00 %.";
  if (s.interestEnabled && s.baseRate === null)
    return "Für Verzugszinsen bitte den aktuellen Basiszinssatz eintragen.";
  return null;
}

/** Zahlungsziel eines Kunden prüfen (null = Standard der Firma) */
export function checkCustomerTerms(terms: {
  paymentTermDays: number | null;
  creditLimit: number | null;
}): string | null {
  if (terms.paymentTermDays !== null && !isInt(terms.paymentTermDays, 0, INVOICE_LIMITS.term))
    return `Zahlungsziel: 0 bis ${INVOICE_LIMITS.term} Tage.`;
  if (
    terms.creditLimit !== null &&
    !(Number.isInteger(terms.creditLimit) && terms.creditLimit >= 0)
  )
    return "Kreditlimit: bitte einen Betrag ab 0 € angeben.";
  return null;
}

/** Name der Stufe: 1 = Zahlungserinnerung, letzte (ab 2) = Letzte Mahnung, dazwischen n. Mahnung */
export function dunningLabel(level: number, levels: number): string {
  if (level <= 1) return "Zahlungserinnerung";
  if (level >= levels) return "Letzte Mahnung";
  return `${level - 1}. Mahnung`;
}

/** Gebühr dieser Stufe in Cent – die Zahlungserinnerung ist frei */
export const dunningFee = (s: InvoiceSettings, level: number) => (level <= 1 ? 0 : s.fee);

/** Fälligkeit: Zahlungsziel-Tage nach dem Versand */
export const invoiceDueAt = (shippedAt: Date, termDays: number) =>
  new Date(shippedAt.getTime() + termDays * DAY_MS);

/** Neue Zahlungsfrist, die eine Mahnung nennt */
export const dunningDeadline = (s: InvoiceSettings, at: Date) =>
  new Date(at.getTime() + s.intervalDays * DAY_MS);

/**
 * Nächste Stufe, die der Worker verschickt, oder null. `level` zählt Mahnungen von Hand mit.
 */
export function nextDunningLevel(
  s: InvoiceSettings,
  order: { dueAt: Date | null; level: number; dunningAt: Date | null },
  now: Date,
): number | null {
  if (!s.autoDunning || !order.dueAt || order.level >= s.levels) return null;
  const from =
    order.level === 0 || !order.dunningAt
      ? order.dueAt.getTime() + s.firstDays * DAY_MS
      : order.dunningAt.getTime() + s.intervalDays * DAY_MS;
  return now.getTime() >= from ? order.level + 1 : null;
}

/** Ganze Tage über der Fälligkeit (0 = noch nicht fällig) */
export function daysOverdue(dueAt: Date | null, now: Date): number {
  if (!dueAt) return 0;
  return Math.max(0, Math.floor((now.getTime() - dueAt.getTime()) / DAY_MS));
}

/**
 * Reicht das Kreditlimit? `open` = Summe der offenen Rechnungen des Kunden ohne diese Bestellung.
 * Deutsche Meldung oder null.
 */
export function creditProblem(limit: number | null, open: number, total: number): string | null {
  if (limit === null) return null;
  if (open + total <= limit) return null;
  return "Dein Rahmen für Kauf auf Rechnung reicht für diese Bestellung nicht. Bitte wähle eine andere Zahlart.";
}

/*
 * Teilzahlungen und Verzugszinsen (Phase O, Sprint O3) – reine Regeln. Zinsen laufen ab dem Tag
 * nach der ersten Zahlungserinnerung (die Mahnung setzt in Verzug) auf die offene Hauptforderung:
 * Basiszinssatz + 5 Prozentpunkte, + 9 bei Rechnungen an eine Firma (§ 288 BGB). Zahlungen tilgen
 * zuerst die Kosten (Mahngebühren), dann die Zinsen, dann die Hauptforderung (§ 367 BGB).
 */

export const INTEREST_POINTS = { consumer: 5, business: 9 } as const;

/** Zinssatz in Prozent pro Jahr; null = keine Zinsen */
export function interestRate(
  s: Pick<InvoiceSettings, "interestEnabled" | "baseRate">,
  business: boolean,
): number | null {
  if (!s.interestEnabled || s.baseRate === null) return null;
  const points = business ? INTEREST_POINTS.business : INTEREST_POINTS.consumer;
  return Math.max(0, s.baseRate / 100 + points);
}

/** „1,27 %“ */
export function formatRate(percent: number): string {
  return `${percent.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
}

export interface BalanceInput {
  /** Rechnungsbetrag abzüglich Gutschriften */
  principal: number;
  /** Mahngebühren mit Zeitpunkt */
  fees: { at: Date; amount: number }[];
  payments: { at: Date; amount: number }[];
  /** Beginn der Verzinsung; null = keine Zinsen */
  interestFrom: Date | null;
  /** Prozent pro Jahr; null = keine Zinsen */
  rate: number | null;
  asOf: Date;
}

export interface Balance {
  /** Offen insgesamt in Cent (gerundet) */
  open: number;
  principal: number;
  fees: number;
  /** Offene Zinsen */
  interest: number;
  /** Alle bis `asOf` angefallenen Zinsen */
  interestTotal: number;
  paid: number;
}

/** Stand einer Rechnung zum Zeitpunkt `asOf` */
export function invoiceBalance(input: BalanceInput): Balance {
  type Event = { at: number; kind: "fee" | "payment"; amount: number };
  const asOf = input.asOf.getTime();
  const events: Event[] = [
    ...input.fees.map((f) => ({ at: f.at.getTime(), kind: "fee" as const, amount: f.amount })),
    ...input.payments.map((p) => ({
      at: p.at.getTime(),
      kind: "payment" as const,
      amount: p.amount,
    })),
  ]
    .filter((e) => e.at <= asOf)
    // Gebühren vor Zahlungen am selben Zeitpunkt
    .sort((a, b) => a.at - b.at || (a.kind === b.kind ? 0 : a.kind === "fee" ? -1 : 1));
  let principal = Math.max(0, input.principal);
  let fees = 0;
  let interest = 0;
  let interestTotal = 0;
  let paid = 0;
  const start = input.interestFrom && input.rate ? input.interestFrom.getTime() : null;
  let last = start ?? asOf;
  const accrue = (until: number) => {
    if (start === null || until <= last) return;
    const from = Math.max(last, start);
    if (until > from) {
      const amount = (principal * input.rate! * (until - from)) / (100 * 365 * DAY_MS);
      interest += amount;
      interestTotal += amount;
    }
    last = until;
  };
  for (const e of events) {
    accrue(e.at);
    if (e.kind === "fee") {
      fees += e.amount;
      continue;
    }
    paid += e.amount;
    let rest = e.amount;
    const take = (open: number) => {
      const used = Math.min(open, rest);
      rest -= used;
      return open - used;
    };
    fees = take(fees);
    interest = take(interest);
    principal = take(principal);
  }
  accrue(asOf);
  const roundedInterest = Math.round(interest);
  return {
    open: Math.max(0, Math.round(principal + fees) + roundedInterest),
    principal,
    fees,
    interest: roundedInterest,
    interestTotal: Math.round(interestTotal),
    paid,
  };
}

/** Beginn der Verzinsung: einen Tag nach der ersten Zahlungserinnerung */
export const interestStart = (firstNoticeAt: Date | null) =>
  firstNoticeAt ? new Date(firstNoticeAt.getTime() + DAY_MS) : null;

/** Rechnung an eine Firma? (Anschrift mit Firmenname) */
export const isBusinessAddress = (address: { company?: string | null }) =>
  Boolean(address.company?.trim());
