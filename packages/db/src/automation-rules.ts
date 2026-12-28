import { addDays, formatBestBefore } from "./batch-rules.js";
import { formatPrice } from "./catalog-rules.js";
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
  if (c.minDays <= c.endDays)
    return "Die kleinste Restlaufzeit muss über dem Ende vor dem MHD liegen.";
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
  listPrice: number;
  bestBefore: string;
}

/** Platzhalter füllen, wie in Mail und Vorschau */
export function bannerValues(c: BannerContent): Record<string, string> {
  return {
    artikel: c.productTitle,
    prozent: String(c.percent),
    preis: formatPrice(c.offerPrice),
    normalpreis: formatPrice(c.listPrice),
    mhd: formatBestBefore(c.bestBefore),
  };
}

/** Banner-Texte: Titel, Preiszeile, Hinweis mit Grund, Alternativtext fürs Bild */
export function bannerLines(c: BannerContent): {
  title: string;
  badge: string;
  price: string;
  listPrice: string;
  note: string;
  alt: string;
} {
  const values = bannerValues(c);
  const title = fillTexts({ ...STANDARD_TEXTS, bannerTitle: c.bannerTitle }, values).bannerTitle;
  const note = `${c.percent} % günstiger, weil das MHD am ${values.mhd} abläuft – solange der Vorrat reicht`;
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
    c.bestBefore,
    c.productTitle,
    c.bannerTitle,
    colors.brand,
    colors.surface,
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
    `**${values.preis}** statt ${values.normalpreis} (−${source.content.percent} %)${
      source.unitPrice ? ` · Grundpreis ${source.unitPrice}` : ""
    }`,
    `Mindestens haltbar bis ${values.mhd}. Das Angebot gilt bis ${formatBestBefore(source.endsOn)}, solange der Vorrat reicht.`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n\n");
  return {
    subject: texts.subject,
    preheader: texts.preheader,
    body,
    ctaLabel: "Zum Angebot",
    ctaHref: `/produkt/${source.productSlug}?angebot=1`,
  };
}
