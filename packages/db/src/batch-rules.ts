/*
 * Chargen und MHD (Phase M2) als reine Funktionen. Ein MHD ist ein Kalendertag (JJJJ-MM-TT);
 * „heute“ gilt in Deutschland. Eine Charge ist ab dem Tag nach ihrem MHD abgelaufen.
 */

export const MAX_BATCH_NUMBER = 40;
/** So viele Tage vor dem MHD warnt die Übersicht */
export const EXPIRY_WARNING_DAYS = 30;

export type BatchStatus = "expired" | "soon" | "ok";

/** Heute in Deutschland als JJJJ-MM-TT */
export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
}

/** Tage addieren (JJJJ-MM-TT, ohne Zeitzonen-Sprünge) */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function batchStatus(bestBefore: string | null, today: string): BatchStatus {
  if (!bestBefore) return "ok";
  if (bestBefore < today) return "expired";
  return bestBefore <= addDays(today, EXPIRY_WARNING_DAYS) ? "soon" : "ok";
}

/** Chargennummer: Leerzeichen zusammenziehen; null = zu lang */
export function normalizeBatchNumber(input: string): string | null {
  const n = input.trim().replace(/\s+/g, " ");
  return n.length > MAX_BATCH_NUMBER ? null : n;
}

/**
 * MHD aus „31.12.2027“, „31.12.27“, „12/2027“ (Monatsende) oder „2027-12-31“; leer = kein MHD.
 * "invalid" bei unlesbarem oder unmöglichem Datum.
 */
export function parseBestBefore(input: string): string | null | "invalid" {
  const text = input.trim();
  if (!text) return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(text))) {
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
  } else if ((match = /^(\d{1,2})[./](\d{4})$/.exec(text))) {
    m = Number(match[1]);
    y = Number(match[2]);
    d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  } else return "invalid";
  if (y < 2000 || y > 2100 || m < 1 || m > 12) return "invalid";
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "invalid";
  return date.toISOString().slice(0, 10);
}

/** 2027-12-31 → 31.12.2027 */
export function formatBestBefore(day: string | null): string {
  if (!day) return "ohne MHD";
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}

/* Rückruf einer Charge (Sprint M3) */

export const RECALL_SUBJECT_MAX = 200;
export const RECALL_BODY_MAX = 10_000;

/** Vorschlag für Betreff und Text – der Händler prüft und ändert ihn vor dem Senden */
export function recallDraft(input: {
  shopName: string;
  productTitle: string;
  variantLabel: string;
  batchNumber: string;
  bestBefore: string | null;
}): { subject: string; body: string } {
  const article = input.variantLabel
    ? `${input.productTitle} (${input.variantLabel})`
    : input.productTitle;
  const mhd = input.bestBefore ? `, MHD ${formatBestBefore(input.bestBefore)}` : "";
  return {
    subject: `Wichtig: Rückruf von „${input.productTitle}“, Charge ${input.batchNumber}`,
    body: [
      "Hallo,",
      `du hast bei ${input.shopName} „${article}“ gekauft. Bei der Charge ${input.batchNumber}${mhd} haben wir ein Problem festgestellt. Bitte verwende den Artikel aus dieser Charge vorsichtshalber nicht mehr.`,
      "Die Chargennummer und das MHD findest du auf der Verpackung. Ist es eine andere Charge, ist alles in Ordnung.",
      "Bitte antworte auf diese Mail – wir erstatten dir den Kaufpreis oder schicken Ersatz.",
      "Entschuldige die Unannehmlichkeiten.",
      `Dein Team von ${input.shopName}`,
    ].join("\n\n"),
  };
}

/** Deutsche Fehlermeldung oder null */
export function recallProblem(input: { subject: string; body: string }): string | null {
  if (!input.subject.trim()) return "Bitte gib einen Betreff an.";
  if (input.subject.length > RECALL_SUBJECT_MAX)
    return `Der Betreff darf höchstens ${RECALL_SUBJECT_MAX} Zeichen haben.`;
  if (!input.body.trim()) return "Bitte gib einen Text an.";
  if (input.body.length > RECALL_BODY_MAX)
    return `Der Text darf höchstens ${RECALL_BODY_MAX} Zeichen haben.`;
  return null;
}
