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

/** Nummer ohne Trennzeichen: „577 86 46-03“, „577.86.46/03“ und „577864603“ sind gleich */
export function normalizeCode(text: string): string {
  return normalizeSearch(text).replace(/[^a-z0-9]/g, "");
}

/** Ab so vielen Zeichen darf ein Suchwort mitten in einer Herstellernummer stehen */
export const MIN_CODE_LENGTH = 4;

/**
 * Aufgeteilt getippte Nummern zusammensetzen: „Akku 577 86 46-03“ → [„Akku“, „577 86 46-03“].
 * null = nichts zusammenzusetzen. Gilt nur zusätzlich zu den einzelnen Wörtern.
 */
export function joinedTerms(terms: string[]): string[] | null {
  const result: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length > 0) result.push(run.join(" "));
    run = [];
  };
  for (const term of terms) {
    if (/^[\d./-]*\d[\d./-]*$/.test(term)) run.push(term);
    else {
      flush();
      result.push(term);
    }
  }
  flush();
  return result.length < terms.length ? result : null;
}

/** Tippfehler zwischen zwei Wörtern (Vertauschen zählt als einer); über max wird abgebrochen */
export function typoDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        value = Math.min(value, before[j - 2]! + 1);
      row.push(value);
    }
    if (Math.min(...row) > max) return max + 1;
    before = last;
    last = row;
  }
  return last[b.length]!;
}

/**
 * Suche ohne Treffer berichtigen: jedes unbekannte Wort durch das ähnlichste aus dem Sortiment
 * ersetzen. Wörter mit Ziffern bleiben immer, wie sie sind – eine andere Teilenummer wäre ein
 * anderes Teil. null = kein Vorschlag.
 */
export function correctSearch(q: string, vocabulary: Iterable<string>): string | null {
  const known = new Map<string, string>();
  for (const word of vocabulary) {
    const key = normalizeSearch(word).replace(/[^\p{L}\p{N}]/gu, "");
    if (key.length >= 3 && !known.has(key)) known.set(key, word);
  }
  const keys = [...known.keys()];
  let changed = false;
  const words = searchTerms(q).map((term) => {
    const key = normalizeSearch(term);
    if (key.length < 3 || /\d/.test(key) || keys.some((k) => k.includes(key))) return term;
    const max = key.length < 8 ? 1 : 2;
    let best: string | null = null;
    let distance = max + 1;
    for (const k of keys) {
      const d = typoDistance(key, k, max);
      if (d < distance) [best, distance] = [k, d];
    }
    if (best === null) return term;
    changed = true;
    return known.get(best)!.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  });
  return changed ? words.join(" ") : null;
}

/** Platzhalter von LIKE wörtlich nehmen („50 %“ sucht das Prozentzeichen) */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
