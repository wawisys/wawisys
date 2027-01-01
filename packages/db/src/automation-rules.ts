import { addDays, formatBestBefore } from "./batch-rules.js";
import { formatPrice } from "./catalog-rules.js";
import {
  REMNANT_DEFAULT_PERCENT,
  REMNANT_MAX_PERCENT,
  remnantReason,
  SLOW_MOVER_DEFAULT_DAYS,
  SLOW_MOVER_DEFAULT_MONTHS,
  slowMoverLimitsProblem,
} from "./remnant-rules.js";
import { articleCount, promotionReason, saleReason, saleUntil } from "./sale-rules.js";
import {
  DEFAULT_OFFER_END_DAYS,
  DEFAULT_OFFER_STEPS,
  daysLeft,
  normalizeSteps,
  offerPrice,
  stepPercent,
  type OfferStep,
} from "./offer-rules.js";

/*
 * KI Automat (Sprint 3): reine Regeln ohne Datenbank – Zeitplan in Europe/Berlin, Kalenderwoche,
 * Auswahl der Charge, Textprüfung. Feste Regeln entscheiden über Artikel, Preis und Menge; die
 * KI schreibt nur Texte (Export "@wawisys/db/automat", läuft auch im Browser).
 */

export const AUTOMATION_APPS = ["mhd_weekly"] as const;
export type AutomationApp = (typeof AUTOMATION_APPS)[number];

export const AUTOMATION_MODES = ["preview", "approval", "auto"] as const;
export type AutomationMode = (typeof AUTOMATION_MODES)[number];

export const MODE_LABELS: Record<AutomationMode, string> = {
  preview: "Nur Vorschau",
  approval: "Mit Freigabe",
  auto: "Vollautomatisch",
};

export const RUN_STATUSES = [
  "planned",
  "prepared",
  "awaiting_approval",
  "approved",
  "live",
  "ended",
  "skipped",
  "failed",
  "stopped",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  planned: "Geplant",
  prepared: "Vorbereitet (nur Vorschau)",
  awaiting_approval: "Wartet auf Freigabe",
  approved: "Freigegeben",
  live: "Live",
  ended: "Beendet",
  skipped: "Übersprungen",
  failed: "Fehlgeschlagen",
  stopped: "Gestoppt",
};

/** Läufe, die noch etwas tun können – „Alles anhalten“ stoppt sie */
export const OPEN_RUN_STATUSES: RunStatus[] = ["planned", "awaiting_approval", "approved", "live"];

export const WEEKDAYS = [
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
  "Sonntag",
] as const;

export interface MhdWeeklyConfig {
  /** Vorbereiten: Wochentag 1 = Montag … 7 = Sonntag, Stunde 0–23 (Europe/Berlin) */
  prepareDay: number;
  prepareHour: number;
  /** Live gehen (nach Freigabe bzw. vollautomatisch) */
  liveDay: number;
  liveHour: number;
  /** Mindestmenge der Charge */
  minQuantity: number;
  /** Restlaufzeit beim Start in Tagen */
  minDays: number;
  maxDays: number;
  /** Rabattstufen und Ende wie beim Angebot je Charge */
  steps: OfferStep[];
  endDays: number;
  /** Vorlage des Angebotsbanners (Sprint 4); gilt für neue Läufe */
  bannerTemplate: BannerTemplate;
  /** Angebotsmail (Sprint 6): automatisch nach bestandener Prüfung der Shopseite, ab Tag/Stunde */
  autoMail: boolean;
  mailDay: number;
  mailHour: number;
  /** Restposten (Sprint M15): Ladenhüter selbst finden; Haken am Artikel gilt immer */
  remnantAuto: boolean;
  /** Ladenhüter: so viele Tage ohne Verkauf … */
  remnantDays: number;
  /** … oder Bestand für mehr als so viele Monate */
  remnantMonths: number;
  /** Rabatt für gefundene Ladenhüter, wenn am Artikel nichts eingetragen ist */
  remnantPercent: number;
}

/** Konzept, Abschnitt 3 und 4: Mi 08:00 vorbereiten, Do 08:00 live, 10 Stück, 24–60 Tage */
export const DEFAULT_MHD_WEEKLY: MhdWeeklyConfig = {
  prepareDay: 3,
  prepareHour: 8,
  liveDay: 4,
  liveHour: 8,
  minQuantity: 10,
  minDays: 24,
  maxDays: 60,
  steps: DEFAULT_OFFER_STEPS,
  endDays: DEFAULT_OFFER_END_DAYS,
  bannerTemplate: "side",
  autoMail: true,
  mailDay: 4,
  mailHour: 10,
  remnantAuto: true,
  remnantDays: SLOW_MOVER_DEFAULT_DAYS,
  remnantMonths: SLOW_MOVER_DEFAULT_MONTHS,
  remnantPercent: REMNANT_DEFAULT_PERCENT,
};

/** Gespeicherte Einstellungen mit Vorgaben auffüllen (ältere Zeilen, fehlende Felder) */
export function mhdWeeklyConfig(
  stored: Partial<MhdWeeklyConfig> | null | undefined,
): MhdWeeklyConfig {
  return { ...DEFAULT_MHD_WEEKLY, ...(stored ?? {}) };
}

/** Prüft die Einstellungen; gibt eine deutsche Fehlermeldung oder null zurück */
export function configProblem(c: MhdWeeklyConfig): string | null {
  const day = (d: number) => Number.isInteger(d) && d >= 1 && d <= 7;
  const hour = (h: number) => Number.isInteger(h) && h >= 0 && h <= 23;
  if (!day(c.prepareDay) || !day(c.liveDay)) return "Wochentag ungültig.";
  if (!hour(c.prepareHour) || !hour(c.liveHour)) return "Uhrzeit: volle Stunde von 0 bis 23.";
  if (weekMinutes(c.liveDay, c.liveHour) <= weekMinutes(c.prepareDay, c.prepareHour))
    return "Live gehen muss in derselben Woche nach dem Vorbereiten liegen.";
  if (!Number.isInteger(c.minQuantity) || c.minQuantity < 1 || c.minQuantity > 100000)
    return "Mindestmenge: 1 bis 100000 Stück.";
  if (!Number.isInteger(c.minDays) || !Number.isInteger(c.maxDays) || c.minDays < 1)
    return "Restlaufzeit in ganzen Tagen ab 1.";
  if (c.maxDays < c.minDays) return "Höchste Restlaufzeit muss über der kleinsten liegen.";
  if (c.maxDays > 3650) return "Höchste Restlaufzeit: 3650 Tage.";
  if (!Number.isInteger(c.endDays) || c.endDays < 0 || c.endDays > 180)
    return "Ende: 0 bis 180 Tage vor dem MHD.";
  if (!BANNER_TEMPLATES.includes(c.bannerTemplate)) return "Vorlage des Banners unbekannt.";
  if (typeof c.autoMail !== "boolean") return "Angebotsmail: an oder aus.";
  if (!day(c.mailDay) || !hour(c.mailHour)) return "Angebotsmail: Wochentag oder Uhrzeit ungültig.";
  if (weekMinutes(c.mailDay, c.mailHour) < weekMinutes(c.liveDay, c.liveHour))
    return "Die Angebotsmail muss in derselben Woche nach dem Live gehen liegen.";
  if (c.minDays <= c.endDays)
    return "Die kleinste Restlaufzeit muss über dem Ende vor dem MHD liegen.";
  if (typeof c.remnantAuto !== "boolean") return "Restposten finden: an oder aus.";
  const slow = slowMoverLimitsProblem({ days: c.remnantDays, months: c.remnantMonths });
  if (slow) return slow;
  if (
    !Number.isInteger(c.remnantPercent) ||
    c.remnantPercent < 1 ||
    c.remnantPercent > REMNANT_MAX_PERCENT
  )
    return `Rabatt für Restposten: 1 bis ${REMNANT_MAX_PERCENT} %.`;
  const steps = normalizeSteps(c.steps, c.endDays);
  return typeof steps === "string" ? steps : null;
}

function weekMinutes(day: number, hour: number) {
  return (day - 1) * 24 * 60 + hour * 60;
}

/** Datum, Wochentag (1–7) und Stunde in Europe/Berlin */
export function berlinParts(now: Date): { date: string; weekday: number; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday!) + 1;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, hour: Number(parts.hour) };
}

/** ISO-Kalenderwoche eines Datums (JJJJ-MM-TT), z. B. „2027-W02“ */
export function isoWeek(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1, 12)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Montag der Woche eines Datums */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return addDays(date, 1 - day);
}

/** Ist der Zeitpunkt (Tag, Stunde) in dieser Woche schon erreicht? */
export function reached(now: Date, day: number, hour: number): boolean {
  const p = berlinParts(now);
  return weekMinutes(p.weekday, p.hour) >= weekMinutes(day, hour);
}

/** Datum (JJJJ-MM-TT) eines Wochentags in der Woche von `date` */
export function dayInWeek(date: string, weekday: number): string {
  return addDays(mondayOf(date), weekday - 1);
}

/** Zeitpunkt „Wochentag, volle Stunde in Berlin“ in der Woche von `date` (Sommer- und Winterzeit) */
export function berlinAt(date: string, weekday: number, hour: number): Date {
  const day = dayInWeek(date, weekday);
  const guess = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  const shift = berlinParts(guess).hour - hour;
  return new Date(guess.getTime() - ((shift + 24) % 24) * 3_600_000);
}

/** Zeitpunkt „Datum, volle Stunde in Berlin“ (Sommer- und Winterzeit) */
export function berlinHour(day: string, hour: number): Date {
  const guess = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  const shift = berlinParts(guess).hour - hour;
  return new Date(guess.getTime() - ((shift + 24) % 24) * 3_600_000);
}

/* Termin je Lauf von Hand (Sprint M16) */

/** So weit im Voraus lässt sich ein Lauf legen, so lange darf er höchstens laufen */
export const SCHEDULE_AHEAD_DAYS = 42;
export const SCHEDULE_MAX_DAYS = 28;

export interface ScheduleInput {
  /** Start (Berlin): Datum und volle Stunde */
  liveDay: string;
  liveHour: number;
  /** Letzter Angebotstag, bis 23:59 Uhr */
  endsOn: string;
  now: Date;
  /** MHD: letzter Verkaufstag der Charge – länger geht das Angebot nicht */
  batchLastSaleDay: string | null;
}

/** Was am Termin nicht stimmt – null, wenn er passt (rein, getestet) */
export function scheduleProblem(input: ScheduleInput): string | null {
  const { liveDay, liveHour, endsOn, now, batchLastSaleDay } = input;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(liveDay) || !day.test(endsOn)) return "Bitte Start und Ende als Datum angeben.";
  if (!Number.isInteger(liveHour) || liveHour < 0 || liveHour > 23)
    return "Uhrzeit: volle Stunde von 0 bis 23.";
  const today = berlinParts(now).date;
  if (liveDay < today || berlinHour(liveDay, liveHour).getTime() < now.getTime() - 3_600_000)
    return "Der Start liegt in der Vergangenheit.";
  if (liveDay > addDays(today, SCHEDULE_AHEAD_DAYS))
    return `Höchstens ${SCHEDULE_AHEAD_DAYS / 7} Wochen im Voraus.`;
  if (endsOn < liveDay) return "Das Ende liegt vor dem Start.";
  if (endsOn > addDays(liveDay, SCHEDULE_MAX_DAYS - 1))
    return `Ein Angebot läuft höchstens ${SCHEDULE_MAX_DAYS / 7} Wochen.`;
  if (batchLastSaleDay && endsOn > batchLastSaleDay)
    return `Länger geht es nicht: Der letzte Verkaufstag der Charge ist der ${formatBestBefore(batchLastSaleDay)}.`;
  return null;
}

/**
 * Mail-Zeit eines Laufs mit eigenem Termin: im selben Abstand zum Start wie im Wochenplan
 * (Vorgabe zwei Stunden), nie vor dem Start.
 */
export function scheduledMailAt(liveAt: Date, config: MhdWeeklyConfig): Date {
  const day = berlinParts(liveAt).date;
  const gap =
    berlinAt(day, config.mailDay, config.mailHour).getTime() -
    berlinAt(day, config.liveDay, config.liveHour).getTime();
  return new Date(liveAt.getTime() + Math.max(0, gap));
}

/**
 * Letzter Angebotstag des Wochenangebots (Sprint 6, Konzept Abschnitt 3): der Tag vor dem
 * Live-Tag der nächsten Woche, z. B. Mittwoch bei Live am Donnerstag – bis 23:59 Uhr.
 */
export function weekOfferEnd(date: string, config: Pick<MhdWeeklyConfig, "liveDay">): string {
  return addDays(dayInWeek(date, config.liveDay), 6);
}

/* Auswahl der Charge (Konzept, Abschnitt 4) */

export interface BatchCandidate {
  batchId: string;
  variantId: string;
  productTitle: string;
  label: string;
  batchNumber: string;
  bestBefore: string;
  onHand: number;
  listPrice: number;
  /** Verkauf je Tag der letzten 28 Tage */
  dailySales: number;
  hasImage: boolean;
}

export interface CandidateVerdict extends BatchCandidate {
  daysLeft: number;
  lastSaleDay: string;
  /** Voraussichtlicher Rest am letzten Verkaufstag ohne Angebot */
  expectedRest: number;
  /** Rest × Normalpreis in Cent */
  rank: number;
  percent: number;
  offerPrice: number;
  /** Warum sie nicht infrage kommt; null = kommt infrage */
  excluded: string | null;
}

/** Bewertet alle Chargen und sortiert die infrage kommenden nach Rang (höchster zuerst) */
export function rankCandidates(
  candidates: BatchCandidate[],
  config: MhdWeeklyConfig,
  today: string,
): CandidateVerdict[] {
  const verdicts = candidates.map((c): CandidateVerdict => {
    const left = daysLeft(c.bestBefore, today);
    const last = addDays(c.bestBefore, -config.endDays);
    const sellDays = Math.max(0, daysLeft(last, today));
    const expectedRest = Math.max(0, Math.round(c.onHand - c.dailySales * sellDays));
    const percent = stepPercent(config.steps, left);
    const excluded = !c.hasImage
      ? "Artikel ohne Bild"
      : c.onHand < config.minQuantity
        ? `Weniger als ${config.minQuantity} Stück`
        : left < config.minDays
          ? "Zu spät für das Wochenangebot"
          : left > config.maxDays
            ? "MHD noch weit weg"
            : expectedRest <= 0
              ? "Verkauft sich voraussichtlich ohne Angebot"
              : null;
    return {
      ...c,
      daysLeft: left,
      lastSaleDay: last,
      expectedRest,
      rank: expectedRest * c.listPrice,
      percent,
      offerPrice: offerPrice(c.listPrice, percent),
      excluded,
    };
  });
  return verdicts.sort(
    (a, b) =>
      Number(a.excluded !== null) - Number(b.excluded !== null) ||
      b.rank - a.rank ||
      a.bestBefore.localeCompare(b.bestBefore),
  );
}

/* Texte: die KI liefert nur Wörter, Zahlen und Daten setzt das System über Platzhalter ein */

export const TEXT_FIELDS = {
  subject: { label: "Betreff", max: 70 },
  preheader: { label: "Vorschautext", max: 120 },
  bannerTitle: { label: "Bannertitel", max: 60 },
  mailText: { label: "Mailtext", max: 700 },
  reason: { label: "Begründung für dich", max: 400 },
} as const;
export type TextField = keyof typeof TEXT_FIELDS;
export type OfferTexts = Record<TextField, string>;

/** Platzhalter, die die KI benutzen darf */
export const PLACEHOLDERS = [
  "{artikel}",
  "{prozent}",
  "{preis}",
  "{normalpreis}",
  "{mhd}",
] as const;

/** Wörter, die nach Gesundheitsversprechen klingen – solcher Text wird verworfen */
const HEALTH = [
  "gesund",
  "heil",
  "immun",
  "abnehm",
  "schlank",
  "krankheit",
  "krebs",
  "cholesterin",
  "blutdruck",
  "entgift",
  "detox",
  "vitamin",
  "medizin",
  "therap",
  "wirkt gegen",
  "beugt vor",
  "vorbeug",
  "stärkt",
  "fatburner",
  "superfood",
];

/**
 * Prüft einen Text der KI: Länge, keine eigenen Zahlen (nur über Platzhalter), keine
 * unbekannten Platzhalter, keine Gesundheitsversprechen, keine Links oder Mail-Adressen.
 * Gibt den Grund zurück oder null.
 */
export function textProblem(field: TextField, value: string): string | null {
  const { label, max } = TEXT_FIELDS[field];
  const text = value.trim();
  if (!text) return `${label} fehlt.`;
  if (text.length > max) return `${label} ist länger als ${max} Zeichen.`;
  // „{prozent} %“ ist erlaubt – das Prozentzeichen gehört zum Platzhalter
  const rest = PLACEHOLDERS.reduce(
    (t, p) => t.split(p).join(" "),
    text.replace(/\{prozent\}\s?%/g, " "),
  );
  if (/[{}]/.test(rest)) return `${label} enthält einen unbekannten Platzhalter.`;
  if (/\d/.test(rest)) return `${label} enthält eigene Zahlen.`;
  if (/[%€$]/.test(rest)) return `${label} enthält eigene Preise oder Prozente.`;
  if (/https?:|www\.|@/.test(rest.toLowerCase()))
    return `${label} enthält einen Link oder eine Adresse.`;
  const lower = rest.toLowerCase();
  const health = HEALTH.find((w) => lower.includes(w));
  if (health) return `${label} klingt nach einem Gesundheitsversprechen („${health}“).`;
  return null;
}

/** Alle Felder prüfen; erster Fehler oder null */
export function textsProblem(texts: OfferTexts): string | null {
  for (const field of Object.keys(TEXT_FIELDS) as TextField[]) {
    const problem = textProblem(field, texts[field] ?? "");
    if (problem) return problem;
  }
  return null;
}

/** Fester Standardtext, wenn die KI aus ist, ausfällt oder Unpassendes liefert */
export const STANDARD_TEXTS: OfferTexts = {
  subject: "Diese Woche günstiger: {artikel}",
  preheader: "{prozent} % günstiger, solange der Vorrat reicht",
  bannerTitle: "{artikel} jetzt günstiger",
  mailText:
    "Diese Woche gibt es {artikel} für {preis} statt {normalpreis}. Die Ware ist mindestens haltbar bis {mhd} – ideal, wenn du bald genießen möchtest. Das Angebot gilt nur, solange der Vorrat reicht.",
  reason: "Diese Charge hat die meiste Ware, die sonst vor dem MHD voraussichtlich liegen bliebe.",
};

/** Standardtext für Restbestände (Preissenkung) – ohne MHD */
export const STANDARD_REMNANT_TEXTS: OfferTexts = {
  subject: "Restposten günstiger: {artikel}",
  preheader: "{prozent} % günstiger, solange der Vorrat reicht",
  bannerTitle: "{artikel} jetzt günstiger",
  mailText:
    "Von {artikel} haben wir nur noch einen Restbestand – darum gibt es ihn jetzt für {preis} statt {normalpreis}. Wenn er weg ist, ist er weg.",
  reason:
    "Dieser Artikel ist als Restbestand markiert; diese Woche gibt es keine passende MHD-Charge.",
};

/** Standardtext für den befristeten Rabatt (Sprint M19) – ohne MHD und ohne „Restbestand“ */
export const STANDARD_SALE_TEXTS: OfferTexts = {
  subject: "Nur für kurze Zeit günstiger: {artikel}",
  preheader: "{prozent} % günstiger – nur für kurze Zeit",
  bannerTitle: "{artikel} jetzt günstiger",
  mailText:
    "Nur für kurze Zeit gibt es {artikel} für {preis} statt {normalpreis}. Danach gilt wieder der normale Preis.",
  reason: "Selbst angelegter befristeter Rabatt.",
};

/** Rabattaktion auf viele Artikel (Sprint M20); {artikel} ist der Name der Aktion */
export const STANDARD_PROMOTION_TEXTS: OfferTexts = {
  subject: "{prozent} % auf {artikel}",
  preheader: "Nur für kurze Zeit günstiger",
  bannerTitle: "{prozent} % auf {artikel}",
  mailText:
    "Nur für kurze Zeit gibt es {prozent} % Rabatt auf {artikel}. Danach gelten wieder die normalen Preise.",
  reason: "Selbst angelegte Rabattaktion.",
};

export type OfferKind = "mhd" | "remnant" | "sale";

/** Standardtext je Art */
export const standardTexts = (kind: OfferKind) =>
  kind === "remnant"
    ? STANDARD_REMNANT_TEXTS
    : kind === "sale"
      ? STANDARD_SALE_TEXTS
      : STANDARD_TEXTS;

/** Restbestand und befristeter Rabatt: das MHD gibt es nicht – Text mit {mhd} wird verworfen */
export function kindTextsProblem(kind: OfferKind, texts: OfferTexts): string | null {
  const problem = textsProblem(texts);
  if (problem) return problem;
  if (kind === "mhd") return null;
  // Was Kunden sehen (die Begründung liest nur der Händler)
  const shown = (Object.keys(texts) as TextField[])
    .filter((f) => f !== "reason")
    .map((f) => texts[f]);
  const what = kind === "sale" ? "Befristeter Rabatt" : "Restbestand";
  if (shown.some((t) => t.includes("{mhd}")))
    return `${what} hat kein MHD – Platzhalter {mhd} passt nicht.`;
  if (shown.some((t) => /mhd|haltbar/i.test(t)))
    return `${what} hat kein MHD – Text spricht von Haltbarkeit.`;
  return null;
}

/** Platzhalter füllen */
export function fillTexts(texts: OfferTexts, values: Record<string, string>): OfferTexts {
  const fill = (t: string) =>
    t.replace(/\{(artikel|prozent|preis|normalpreis|mhd)\}/g, (_, k: string) => values[k] ?? "");
  return Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, fill(v)])) as OfferTexts;
}

/* ---------- Angebotsbanner (Sprint 4) ---------- */

/** Foto rechts neben dem Text, oder Foto über die ganze Fläche mit abgedunkeltem Text-Feld */
export const BANNER_TEMPLATES = ["side", "background"] as const;
export type BannerTemplate = (typeof BANNER_TEMPLATES)[number];
export const BANNER_TEMPLATE_LABELS: Record<BannerTemplate, string> = {
  side: "Foto rechts",
  background: "Foto als Hintergrund",
};

/** Die drei Bildformate: Startseite (Rechner), Handy hochkant, Mail und Social */
export const BANNER_FORMATS = {
  banner: { width: 1920, height: 800, label: "Startseite" },
  portrait: { width: 1080, height: 1350, label: "Handy hochkant" },
  social: { width: 1200, height: 628, label: "Mail und Social" },
} as const;
export type BannerFormat = keyof typeof BANNER_FORMATS;

/** Abdunklung über dem Foto bei „Foto als Hintergrund“: weißer Text bleibt über 4,5:1 */
export const BANNER_SHADE = 0.6;

/** Was im Banner steht – aus dem Lauf und dem Angebot von heute */
export interface BannerContent {
  productTitle: string;
  /** Bannertitel mit Platzhaltern (aus den Texten des Laufs) */
  bannerTitle: string;
  percent: number;
  offerPrice: number;
  /** MHD: Normalpreis; Restbestand: niedrigster Preis der letzten 30 Tage vor der Senkung */
  listPrice: number;
  /** null = Restbestand (Preissenkung) oder befristeter Rabatt */
  bestBefore: string | null;
  /** Befristeter Rabatt (Sprint M19): letzter Angebotstag; sonst null bzw. leer */
  saleEndsOn?: string | null;
  /** Rabattaktion auf viele Artikel (Sprint M20): Aktionsseite und Zahl der Artikel */
  promotion?: { slug: string; articles: number } | null;
}

/**
 * Link aus Banner und Mail: MHD auf die Angebotsoption, Restbestand auf die Artikelseite, eine
 * Rabattaktion (Sprint M20) auf ihre Aktionsseite
 */
export function offerHref(
  c: Pick<BannerContent, "bestBefore" | "promotion">,
  productSlug: string,
): string {
  if (c.promotion) return `/aktion/${c.promotion.slug}`;
  return c.bestBefore ? `/produkt/${productSlug}?angebot=1` : `/produkt/${productSlug}`;
}

/** Platzhalter füllen, wie in Mail und Vorschau */
export function bannerValues(c: BannerContent): Record<string, string> {
  return {
    artikel: c.productTitle,
    prozent: String(c.percent),
    preis: formatPrice(c.offerPrice),
    normalpreis: formatPrice(c.listPrice),
    mhd: c.bestBefore ? formatBestBefore(c.bestBefore) : "",
  };
}

/** Banner-Texte: Titel, Preiszeile, Hinweis mit Grund, Alternativtext fürs Bild */
export function bannerLines(c: BannerContent): {
  title: string;
  badge: string;
  /** Rabattpreis; bei einer Rabattaktion (Sprint M20) die Zahl der Artikel */
  price: string;
  /** Streichpreis; leer bei einer Rabattaktion */
  listPrice: string;
  note: string;
  alt: string;
} {
  const values = bannerValues(c);
  const title = fillTexts({ ...STANDARD_TEXTS, bannerTitle: c.bannerTitle }, values).bannerTitle;
  if (c.promotion && c.saleEndsOn) {
    const articles = articleCount(c.promotion.articles);
    const note = `${promotionReason(c.percent)} – ${saleUntil(c.saleEndsOn)}`;
    return {
      title,
      badge: `−${c.percent} %`,
      price: articles,
      listPrice: "",
      note,
      alt: `${c.percent} % auf ${c.productTitle}: ${articles}, ${note}`,
    };
  }
  const note = c.bestBefore
    ? `${c.percent} % günstiger, weil das MHD am ${values.mhd} abläuft – solange der Vorrat reicht`
    : c.saleEndsOn
      ? `${saleReason(c.percent, c.listPrice)} – ${saleUntil(c.saleEndsOn)}`
      : `${remnantReason(c.percent, c.listPrice)} – solange der Vorrat reicht`;
  return {
    title,
    badge: `−${c.percent} %`,
    price: values.preis!,
    listPrice: values.normalpreis!,
    note,
    alt: `${c.productTitle}: ${values.preis} statt ${values.normalpreis} (−${c.percent} %), ${note}`,
  };
}

/** Schriftgröße des Titels nach Länge (Bilder): lange Titel werden kleiner statt abgeschnitten */
export function bannerTitleSize(title: string, base: number): number {
  const n = [...title].length;
  if (n <= 28) return base;
  if (n <= 45) return Math.round(base * 0.82);
  return Math.round(base * 0.66);
}

/** Schlüssel der gerenderten Bilder – ändert sich etwas davon, wird neu gerendert */
export function bannerKey(
  c: BannerContent,
  template: BannerTemplate,
  imagePath: string | null,
  colors: { brand: string; surface: string },
): string {
  return [
    template,
    imagePath ?? "-",
    c.percent,
    c.offerPrice,
    c.listPrice,
    c.bestBefore ?? (c.saleEndsOn ? `bis-${c.saleEndsOn}` : "rest"),
    c.productTitle,
    c.bannerTitle,
    colors.brand,
    colors.surface,
    ...(c.promotion ? [`aktion-${c.promotion.articles}`] : []),
  ].join("|");
}

/* ---------- Angebotsmail (Sprint 5) ---------- */

/** Was die Angebotsmail braucht – aus der Kampagne des Laufs (CampaignView) */
export interface OfferMailSource {
  content: BannerContent;
  texts: OfferTexts;
  endsOn: string;
  unitPrice: string | null;
  productSlug: string;
}

/** Werte im Textformat der Inhaltsseiten: keine Auszeichnung aus Artikeldaten */
const plain = (v: string) =>
  v
    .replace(/[*[\]()!#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Inhalt der Angebotsmail im Newsletter-Format (Bild, Titel, Text, Preis, Grundpreis, MHD, Ende,
 * „solange der Vorrat reicht“, Knopf). Impressum und Abmeldelink setzt der Newsletter-Rahmen.
 */
export function offerMailContent(
  source: OfferMailSource,
  imagePath: string | null,
): { subject: string; preheader: string; body: string; ctaLabel: string; ctaHref: string } {
  const values = bannerValues(source.content);
  const texts = fillTexts(source.texts, values);
  const lines = bannerLines({ ...source.content, bannerTitle: source.texts.bannerTitle });
  const body = [
    imagePath ? `![${plain(lines.alt)}](/media/${imagePath})` : null,
    `## ${plain(lines.title)}`,
    plain(texts.mailText),
    source.content.promotion
      ? `**${source.content.percent} % Rabatt** auf ${articleCount(source.content.promotion.articles)}`
      : `**${values.preis}** statt ${values.normalpreis} (−${source.content.percent} %)${
          source.unitPrice ? ` · Grundpreis ${source.unitPrice}` : ""
        }`,
    source.content.bestBefore
      ? `Mindestens haltbar bis ${values.mhd}. Das Angebot gilt bis ${formatBestBefore(source.endsOn)}, solange der Vorrat reicht.`
      : source.content.saleEndsOn
        ? `${source.content.promotion ? promotionReason(source.content.percent) : saleReason(source.content.percent, source.content.listPrice)}. ${saleUntil(source.content.saleEndsOn)}, danach ${source.content.promotion ? "gelten wieder die normalen Preise" : "gilt wieder der normale Preis"}.`
        : `${remnantReason(source.content.percent, source.content.listPrice)}. Restposten – nur, solange der Vorrat reicht.`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n\n");
  return {
    subject: texts.subject,
    preheader: texts.preheader,
    body,
    ctaLabel: source.content.promotion ? "Zur Aktion" : "Zum Angebot",
    ctaHref: offerHref(source.content, source.productSlug),
  };
}

type MailContent = ReturnType<typeof offerMailContent>;

/**
 * Eine Angebotsmail für die ganze Woche (Sprint M15): das erste Angebot mit Betreff und Knopf,
 * jedes weitere darunter mit eigenem Link – so bekommt niemand zwei Automat-Mails in einer Woche.
 */
export function offerMailBundle(
  main: MailContent,
  extras: { content: MailContent; remnant: boolean }[],
): MailContent {
  if (extras.length === 0) return main;
  const more = extras.map(
    ({ content, remnant }) =>
      `${content.body}\n\n[${remnant ? "Zum Restposten" : content.ctaLabel}](${content.ctaHref})`,
  );
  return { ...main, body: [main.body, ...more].join("\n\n---\n\n") };
}

/* ---------- Prüfung der Shopseite (Sprint 6) ---------- */

export type ShopCheckKey = "page" | "price" | "note" | "buy" | "banner";

export interface ShopCheckItem {
  key: ShopCheckKey;
  ok: boolean;
  message: string;
}

export const SHOP_CHECK_LABELS: Record<ShopCheckKey, string> = {
  page: "Artikelseite erreichbar",
  price: "Angebotspreis",
  note: "Hinweis zum Grund",
  buy: "Kaufen möglich",
  banner: "Banner mit Link auf der Startseite",
};

/** So oft wird nach dem Livegang geprüft, bevor Angebot und Banner zurückgenommen werden */
export const SHOP_CHECK_ATTEMPTS = 3;

export interface ShopPage {
  status: number;
  html: string;
}

/** Text ohne Tags und mit normalen Leerzeichen – zum Vergleichen */
function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|\u00a0|\u202f/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/**
 * Wertet die abgerufenen Seiten aus (die App ruft sie wie ein Kunde ab): Artikelseite mit
 * `?angebot=1` zeigt die Angebotsoption mit dem Preis von heute, den MHD-Hinweis und Bestand;
 * die Startseite zeigt das Angebotsbanner mit Link zum Angebot.
 */
export function evaluateShopCheck(
  pages: { product: ShopPage | null; home: ShopPage | null; promotion?: ShopPage | null },
  expected: {
    productSlug: string;
    offerPrice: number;
    percent: number;
    /** null = Restbestand oder befristeter Rabatt: Hinweis auf den Tiefstpreis der letzten 30 Tage statt MHD */
    bestBefore: string | null;
    /** Rabattaktion (Sprint M20): das Banner führt zur Aktionsseite */
    promotion?: BannerContent["promotion"];
  },
): ShopCheckItem[] {
  const items: ShopCheckItem[] = [];
  const product = pages.product;
  const reachable = !!product && product.status === 200;
  const promotionOk = !expected.promotion || pages.promotion?.status === 200;
  items.push({
    key: "page",
    ok: reachable && promotionOk,
    message: !promotionOk
      ? pages.promotion
        ? `Aktionsseite antwortet mit ${pages.promotion.status}.`
        : "Aktionsseite nicht erreichbar."
      : reachable
        ? expected.promotion
          ? "Artikel- und Aktionsseite laden."
          : "Artikelseite lädt."
        : product
          ? `Artikelseite antwortet mit ${product.status}.`
          : "Artikelseite nicht erreichbar.",
  });
  // Ganze Seite ohne Skripte: mit normaler Ware als Auswahl „Angebot −N %“, ohne normale Ware
  // direkt als Preis mit Grund „N % günstiger, weil das MHD am … abläuft“
  const text = reachable ? pageText(product.html) : "";
  const price = formatPrice(expected.offerPrice).replace(/\s/g, " ");
  const date = expected.bestBefore ? formatBestBefore(expected.bestBefore) : "";
  const percentShown =
    text.includes(`−${expected.percent} %`) || text.includes(`${expected.percent} % günstiger`);
  items.push({
    key: "price",
    ok: reachable && text.includes(price) && percentShown,
    message: !reachable
      ? "Ohne Artikelseite kein Preis."
      : text.includes(price) && percentShown
        ? `${price} (−${expected.percent} %) wird angezeigt.`
        : `Erwartet ${price} (−${expected.percent} %), nicht gefunden.`,
  });
  const noteShown = expected.bestBefore
    ? text.includes(`Mindestens haltbar bis ${date}`) || text.includes(`MHD am ${date}`)
    : text.includes("niedrigste Preis der letzten 30 Tage");
  items.push({
    key: "note",
    ok: noteShown,
    message: expected.bestBefore
      ? noteShown
        ? `MHD ${date} wird genannt.`
        : `Hinweis auf das MHD ${date} fehlt.`
      : noteShown
        ? "Tiefstpreis der letzten 30 Tage wird genannt."
        : "Hinweis auf den niedrigsten Preis der letzten 30 Tage fehlt.",
  });
  const button = reachable
    ? (/<button[^>]*data-wws="kaufen-knopf"[^>]*>[\s\S]*?<\/button>/.exec(product.html)?.[0] ?? "")
    : "";
  const buyable = !!button && !/\sdisabled(=""|\s|>)/.test(button.split(">")[0]! + ">");
  const soldOut = /Ausverkauft|nicht lieferbar/i.test(pageText(button));
  items.push({
    key: "buy",
    ok: buyable && !soldOut,
    message: !button
      ? "Kein Knopf „In den Warenkorb“."
      : buyable && !soldOut
        ? "„In den Warenkorb“ ist aktiv."
        : "Der Kaufknopf ist gesperrt.",
  });
  const home = pages.home;
  const banner =
    !!home &&
    home.status === 200 &&
    /data-angebotsbanner=""/.test(home.html) &&
    home.html.includes(offerHref(expected, expected.productSlug));
  items.push({
    key: "banner",
    ok: banner,
    message: banner
      ? "Startseite zeigt das Banner mit Link zum Angebot."
      : !home || home.status !== 200
        ? "Startseite nicht erreichbar."
        : "Kein Angebotsbanner mit Link auf der Startseite.",
  });
  return items;
}

/* ---------- Ergebnis eines Laufs (Sprint 6) ---------- */

export interface RunResult {
  /** verkaufte Angebotsstücke (ohne stornierte Bestellungen) */
  sold: number;
  /** Umsatz brutto in Cent */
  revenue: number;
  /** Rest der Charge bzw. des Artikels (Restbestand) */
  rest: number;
  /** Abmeldungen vom Newsletter seit der Angebotsmail; null = keine Mail */
  unsubscribes: number | null;
}

export function formatRunResult(r: RunResult): string {
  return [
    `${r.sold} Stück verkauft`,
    `${formatPrice(r.revenue)} Umsatz`,
    `Rest ${r.rest} Stück`,
    r.unsubscribes === null
      ? "keine Angebotsmail"
      : `${r.unsubscribes} ${r.unsubscribes === 1 ? "Abmeldung" : "Abmeldungen"}`,
  ].join(", ");
}
