/*
 * Bewertungen ohne Datenbank (Phase R): Anzeigename, Sortierungen, Schimpfwortfilter und der
 * Pflichthinweis nach § 5b Abs. 3 UWG. Auch im Browser nutzbar (Export "@wawisys/db/reviews").
 */

export const MAX_REVIEW_PHOTOS = 5;
export const REVIEW_TITLE_MAX = 120;
export const REVIEW_BODY_MIN = 10;
export const REVIEW_BODY_MAX = 5000;
/** Bestätigungslink gilt so lange */
export const REVIEW_CONFIRM_DAYS = 7;

export const REVIEW_SORTS = {
  relevant: "Relevanteste",
  neueste: "Neueste",
  beste: "Beste",
  schlechteste: "Schlechteste",
  fotos: "Mit Fotos",
  hilfreich: "Hilfreichste",
} as const;

export type ReviewSort = keyof typeof REVIEW_SORTS;

export const isReviewSort = (value: unknown): value is ReviewSort =>
  typeof value === "string" && Object.hasOwn(REVIEW_SORTS, value);

/** „Erika Mustermann“ → „Erika M.“; ein Wort bleibt, wie es ist */
export function reviewDisplayName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Kunde";
  if (parts.length === 1) return parts[0]!;
  return `${parts[0]} ${parts.at(-1)!.charAt(0).toUpperCase()}.`;
}

/** 4.36 → „4,4“ */
export function formatRating(value: number): string {
  return value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Kurze Liste deutlicher Beleidigungen – ein Treffer veröffentlicht nicht, sondern legt zur Prüfung vor
const PROFANITY = [
  "arschloch",
  "wichser",
  "fotze",
  "hurensohn",
  "missgeburt",
  "spast",
  "drecksau",
  "scheisskerl",
  "scheißkerl",
  "fuck",
  "motherfucker",
  "asshole",
  "bitch",
  "cunt",
];
const PROFANITY_PATTERN = new RegExp(`(^|[^\\p{L}])(${PROFANITY.join("|")})`, "iu");
// Links und Adressen sind meist Werbung oder persönliche Daten
const LINK_PATTERN = /(https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+/i;

/** Grund für die Prüfung oder null, wenn der Text unauffällig ist */
export function reviewFlag(text: string): string | null {
  if (PROFANITY_PATTERN.test(text)) return "Schimpfwort";
  if (LINK_PATTERN.test(text)) return "Link oder E-Mail-Adresse";
  return null;
}

export interface ReviewSettingsRule {
  whoCanReview: "buyers" | "everyone";
  publish: "instant" | "review";
}

/**
 * Pflichthinweis, ob und wie die Echtheit der Bewertungen geprüft wird (§ 5b Abs. 3 UWG), samt der
 * Regel, dass nicht nach Sternen aussortiert wird (UWG Anhang Nr. 23b/23c).
 */
/** `importedFrom`: Quellen übernommener Bewertungen, die gerade zu sehen sind (Umzug, R3) */
/** `kind`: Hinweis für Artikel- oder für Shopbewertungen (R4) */
export function reviewTransparency(
  settings: ReviewSettingsRule,
  importedFrom: string[] = [],
  kind: "product" | "shop" = "product",
): string[] {
  const sources = [...new Set(importedFrom)];
  const bought = kind === "shop" ? "bei uns bestellt haben" : "den Artikel bei uns gekauft haben";
  return [
    settings.whoCanReview === "buyers"
      ? `Bewerten können nur Kundinnen und Kunden, die ${bought}. Wir prüfen das anhand der E-Mail-Adresse der Bestellung, die vor der Veröffentlichung bestätigt werden muss.`
      : `Bewerten kann jede Person mit bestätigter E-Mail-Adresse. Bewertungen von Kundinnen und Kunden, die ${bought}, tragen den Hinweis „Verifizierter Kauf“.`,
    settings.publish === "review"
      ? "Wir sehen jede Bewertung vor der Veröffentlichung an."
      : "Bewertungen erscheinen nach der Bestätigung sofort.",
    `Wir veröffentlichen Bewertungen unabhängig von der Sternezahl. Verborgen werden nur Beiträge mit Beleidigungen, Werbung, persönlichen Daten oder ${kind === "shop" ? "ohne Bezug zum Einkauf" : "ohne Bezug zum Artikel"}.`,
    ...(sources.length > 0
      ? [
          `Bewertungen mit dem Hinweis „Übernommen von …“ stammen aus unserem früheren Shop (${sources.join(", ")}) und wurden dort abgegeben. Sie wurden nicht nach den Regeln oben geprüft; „Verifizierter Kauf“ steht nur dort, wo der frühere Shop den Kauf bestätigt hat.`,
        ]
      : []),
  ];
}

/** Nutzungsbedingungen, denen man mit dem Absenden zustimmt */
export const REVIEW_TERMS = [
  "Die Bewertung gibt meine eigene Erfahrung mit dem Artikel wieder.",
  "Fotos habe ich selbst aufgenommen; darauf ist niemand erkennbar, der nicht zugestimmt hat.",
  "Der Shop darf Bewertung, Fotos und meinen gekürzten Namen im Shop und in Suchmaschinen zeigen. Meine E-Mail-Adresse wird nicht veröffentlicht.",
  "Ich kann die Löschung jederzeit beim Shop verlangen.",
];

/** Nutzungsbedingungen für Shopbewertungen (R4) – ohne Fotos */
export const SHOP_REVIEW_TERMS = [
  "Die Bewertung gibt meine eigene Erfahrung mit diesem Shop wieder (Service, Versand, Einkauf).",
  "Der Shop darf die Bewertung und meinen gekürzten Namen im Shop zeigen. Meine E-Mail-Adresse wird nicht veröffentlicht.",
  "Ich kann die Löschung jederzeit beim Shop verlangen.",
];

/* Kundenfragen zum Artikel (R4) */

export const QUESTION_MIN = 10;
export const QUESTION_MAX = 1000;
export const QUESTION_ANSWER_MAX = 2000;
export const QUESTION_CONFIRM_DAYS = 7;

/** Nutzungsbedingungen für Fragen */
export const QUESTION_TERMS = [
  "Der Shop darf meine Frage mit seiner Antwort und meinem gekürzten Namen beim Artikel zeigen. Meine E-Mail-Adresse wird nicht veröffentlicht.",
  "Ich kann die Löschung jederzeit beim Shop verlangen.",
];

/** Hinweis zu Fragen im Shop: was erscheint und wann */
export const QUESTION_NOTE =
  "Fragen erscheinen hier, sobald der Shop sie beantwortet hat. Die Antwort bekommst du auch per Mail.";

/* Verwalten (R3) */

export const REVIEW_REPLY_MAX = 2000;
export const REVIEW_TAG_MAX = 30;
export const REVIEW_TAGS_PER_REVIEW = 10;
/** Bis einschließlich so vieler Sterne kommt der Hinweis an den Händler sofort */
export const REVIEW_NOTICE_STARS = 3;
/** Stunde (Europe/Berlin), zu der die Tagesübersicht neuer Bewertungen kommt */
export const REVIEW_DIGEST_HOUR = 18;

/** „ Versand “ → „Versand“; leer oder zu lang → null */
export function normalizeReviewTag(tag: string): string | null {
  const t = tag.trim().replace(/\s+/g, " ");
  return t && t.length <= REVIEW_TAG_MAX ? t : null;
}

/** Nächster Zeitpunkt der Tagesübersicht: heute bzw. morgen um 18 Uhr deutscher Zeit */
export function nextDigestAt(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  for (const addDays of [0, 1]) {
    // 18 Uhr Berlin ist 16 oder 17 Uhr UTC – die passende Stunde ergibt sich aus der Probe
    for (const utcHour of [REVIEW_DIGEST_HOUR - 2, REVIEW_DIGEST_HOUR - 1]) {
      const candidate = new Date(
        Date.UTC(get("year"), get("month") - 1, get("day") + addDays, utcHour),
      );
      const hour = Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Berlin",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(candidate),
      );
      if (hour === REVIEW_DIGEST_HOUR && candidate > now) return candidate;
    }
  }
  return new Date(now.getTime() + 86_400_000);
}

/* Melden (R3, DSA Art. 16) */

/** Gründe für eine Meldung – dieselben sachlichen Gründe, aus denen der Händler verbergen darf */
export const REVIEW_REPORT_REASONS = [
  "Beleidigung oder Hassrede",
  "Werbung oder Spam",
  "Persönliche Daten",
  "Kein Bezug zum Artikel",
  "Gefälscht oder nicht echt",
  "Rechtsverletzung",
] as const;

export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];

export const REVIEW_REPORT_DETAILS_MAX = 1000;

/* Eigene Fragen (R3) */

export const REVIEW_QUESTION_KINDS = {
  choice: "Auswahl",
  scale: "Skala 0–10",
  text: "Kurzer Text",
} as const;

export type ReviewQuestionKind = keyof typeof REVIEW_QUESTION_KINDS;

export const REVIEW_QUESTION_LABEL_MAX = 80;
export const REVIEW_QUESTION_OPTION_MAX = 40;
export const REVIEW_QUESTION_OPTIONS = { min: 2, max: 8 } as const;
export const REVIEW_ANSWER_TEXT_MAX = 120;

export interface ReviewQuestionRule {
  id: string;
  kind: ReviewQuestionKind;
  label: string;
  options: string[];
  required: boolean;
}

export interface ReviewAnswerInput {
  questionId: string;
  value: string;
}

/** Feldname im Formular */
export const answerField = (questionId: string) => `frage_${questionId}`;

/**
 * Antworten aus dem Formular prüfen: Auswahl nur aus den Optionen, Skala ganze Zahl 0–10, Text
 * kurz. Leere freiwillige Fragen fallen weg. Fehler sind nach Feldname geordnet.
 */
export function parseReviewAnswers(
  questions: ReviewQuestionRule[],
  values: Record<string, string | undefined>,
): { answers: ReviewAnswerInput[]; errors: Record<string, string> } {
  const answers: ReviewAnswerInput[] = [];
  const errors: Record<string, string> = {};
  for (const q of questions) {
    const field = answerField(q.id);
    const value = (values[field] ?? "").trim().replace(/\s+/g, " ");
    if (!value) {
      if (q.required) errors[field] = `Bitte beantworte „${q.label}“.`;
      continue;
    }
    if (q.kind === "choice" && !q.options.includes(value)) {
      errors[field] = "Bitte eine der Antworten wählen.";
    } else if (q.kind === "scale" && !/^(10|[0-9])$/.test(value)) {
      errors[field] = "Bitte einen Wert von 0 bis 10 wählen.";
    } else if (q.kind === "text" && value.length > REVIEW_ANSWER_TEXT_MAX) {
      errors[field] = `Höchstens ${REVIEW_ANSWER_TEXT_MAX} Zeichen.`;
    } else {
      answers.push({ questionId: q.id, value });
    }
  }
  return { answers, errors };
}

/** Anzeige an der Bewertung: „8 von 10“ bzw. die Antwort selbst */
export function formatReviewAnswer(kind: ReviewQuestionKind, value: string): string {
  return kind === "scale" ? `${value} von 10` : value;
}

/** Optionen aus dem Textfeld (eine je Zeile) – getrimmt, ohne Doppelte */
export function parseQuestionOptions(text: string): string[] {
  const seen = new Set<string>();
  const options: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const option = line.trim().replace(/\s+/g, " ");
    if (option && !seen.has(option.toLowerCase())) {
      seen.add(option.toLowerCase());
      options.push(option);
    }
  }
  return options;
}
