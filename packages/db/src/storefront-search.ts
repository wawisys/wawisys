/*
 * Suche im Shop: Eingabe → Suchwörter. Umlaute, Leerzeichen und Bindestriche zählen nicht
 * („Raeder“ = „Räder“, „S7MaxV“ = „S7 MaxV“); die Abfrage vereinheitlicht den Titel genauso.
 */

export const SEARCH_MAX_LENGTH = 100;
const MAX_TERMS = 8;

/** Ersetzungen für Suchwort und Titel, in dieser Reihenfolge (nach Kleinschreibung) */
export const SEARCH_REPLACEMENTS = [
  ["ä", "ae"],
  ["ö", "oe"],
  ["ü", "ue"],
  ["ß", "ss"],
  ["-", ""],
  [" ", ""],
] as const;

/** Eingabe aus der Adresse: eine Zeile, höchstens 100 Zeichen */
export function cleanSearch(input: unknown): string {
  return typeof input === "string"
    ? input.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX_LENGTH).trim()
    : "";
}

export function normalizeSearch(text: string): string {
  return SEARCH_REPLACEMENTS.reduce(
    (value, [from, to]) => value.replaceAll(from, to),
    text.toLowerCase(),
  );
}

/** Suchwörter; jedes muss im Artikel vorkommen. Wörter nur aus Bindestrichen fallen weg. */
export function searchTerms(q: string): string[] {
  return cleanSearch(q)
    .split(" ")
    .filter((term) => normalizeSearch(term) !== "")
    .slice(0, MAX_TERMS);
}

/** Platzhalter von LIKE wörtlich nehmen („50 %“ sucht das Prozentzeichen) */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
