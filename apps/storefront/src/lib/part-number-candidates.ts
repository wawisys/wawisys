/*
 * Herstellernummer per Kamera (Sprint Q9): aus dem Text, den die Texterkennung auf einem
 * Typenschild liest, die Nummern machen, die sich als Suche lohnen. Rein und getestet – das Bild
 * selbst sieht diese Funktion nie, nur den erkannten Text.
 */

export const MAX_CANDIDATES = 6;
const MIN_LENGTH = 4;
const MAX_LENGTH = 30;

/** Beschriftungen, hinter denen die gesuchte Nummer steht (Vorrang) */
const PREFERRED =
  /\b(?:art(?:ikel)?\.?\s*-?\s*nr|artnr|item\s*no|type|typ|model(?:l)?|mod|p\/?n|part\s*no|pnc|prod(?:uct)?\.?\s*no|e-?nr|ref)\b\.?:?/i;
/** Seriennummern sucht niemand – nach hinten */
const SERIAL = /\b(?:s\/?n|ser(?:ial)?(?:\.|\s*no)?|serien(?:nummer|nr)?)\b\.?:?/i;

/** Verwechsler der Texterkennung, nur in Blöcken, die sonst aus Ziffern bestehen */
const LOOKALIKE: Record<string, string> = {
  O: "0",
  Q: "0",
  D: "0",
  I: "1",
  L: "1",
  S: "5",
  B: "8",
  Z: "2",
};

function fixDigits(block: string): string {
  // Nur zwischen zwei Ziffern ist ein O sicher eine 0 – „140S“ bleibt ein Modell mit S
  let out = block;
  for (let i = 0; i < 2; i++)
    out = out.replace(/(?<=\d)[OQDILSBZ](?=\d)/g, (c) => LOOKALIKE[c] ?? c);
  return out;
}

/** Eine Zeile in Nummern zerlegen: Blöcke mit Leerzeichen, -, / oder . dazwischen gehören zusammen */
function numbersIn(line: string): string[] {
  const out: string[] = [];
  // Teile aus Buchstaben/Ziffern, getrennt durch höchstens ein Trennzeichen
  const re = /[A-Z0-9]+(?:[ \-/.][A-Z0-9]+)*/g;
  for (const match of line.toUpperCase().replace(/[|]/g, "1").matchAll(re)) {
    const raw = match[0];
    const parts = raw.split(/[ \-/.]/);
    // Wörter ohne Ziffern trennen die Nummer: „TYPE 967 62 34-01 MADE“ → „967 62 34-01“
    let run: string[] = [];
    const flush = () => {
      if (run.length > 0) out.push(run.join(" "));
      run = [];
    };
    for (const [i, part] of parts.entries()) {
      const fixed = fixDigits(part);
      if (/\d/.test(fixed)) run.push(fixed);
      // Kurzes Buchstabenkürzel vor Ziffern gehört dazu: „LC 140S“, „WG 779“
      else if (fixed.length <= 3 && /\d/.test(parts[i + 1] ?? "")) {
        flush();
        run.push(fixed);
      } else flush();
    }
    flush();
  }
  return out;
}

/** Für die Suche: Trennzeichen raus (die Suche ignoriert sie ohnehin), Großbuchstaben */
const compact = (s: string) => s.replace(/[ \-/.]/g, "");

/**
 * Nummern-Kandidaten aus erkanntem Text, beste zuerst, höchstens sechs. Gezeigt wird die Nummer
 * mit Trennzeichen, wie auf dem Schild – die Suche ist gegen Leerzeichen und Bindestriche gleich.
 */
export function partNumberCandidates(text: string): string[] {
  const scored: { value: string; score: number; order: number }[] = [];
  let order = 0;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const preferred = PREFERRED.exec(line);
    const serial = SERIAL.exec(line);
    // Beschriftung allein in einer Zeile: gilt für die nächste
    const previous = lines[i - 1] ?? "";
    const labelAbove =
      PREFERRED.test(previous) && numbersIn(previous.replace(PREFERRED, "")).length === 0;
    const serialAbove =
      SERIAL.test(previous) && numbersIn(previous.replace(SERIAL, "")).length === 0;
    // Nur der Teil hinter der Beschriftung zählt als Nummer; die Beschriftung selbst nicht
    const label = preferred ?? serial;
    const rest = label ? line.slice(label.index + label[0].length) : line;
    for (const value of numbersIn(rest)) {
      const key = compact(value);
      if (key.length < MIN_LENGTH || key.length > MAX_LENGTH) continue;
      if (!/\d/.test(key)) continue;
      // Reine Jahreszahlen und Einheiten (2019, 230V, 50HZ) sind keine Nummer
      if (
        /^(19|20)\d\d$/.test(key) ||
        /^\d+(V|W|HZ|KW|MM|CM|KG|DB|MAH|AH|RPM|MIN)$/.test(key) ||
        /^IP[X\d]\d$/.test(key)
      )
        continue;
      let score = Math.min(key.length, 12);
      if (/[A-Z]/.test(key) && /\d/.test(key)) score += 2;
      if (preferred && !serial) score += 20;
      else if (labelAbove && !serial) score += 15;
      if (serial || serialAbove) score -= 30;
      scored.push({ value, score, order: order++ });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const { value } of scored) {
    const key = compact(value);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length === MAX_CANDIDATES) break;
  }
  return result;
}

/** Barcode-Inhalt als Kandidat: nur sinnvolle Zeichen, keine Adressen aus QR-Codes */
export function barcodeCandidate(raw: string): string | null {
  const value = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  const clean = value.replace(/[^A-Za-z0-9 \-/.]/g, "").trim();
  return clean.length >= MIN_LENGTH && clean.length <= MAX_LENGTH && /\d/.test(clean)
    ? clean.toUpperCase()
    : null;
}
