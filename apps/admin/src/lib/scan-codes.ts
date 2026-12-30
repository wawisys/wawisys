/*
 * Scanner (Lager, Versand): gescannte Codes säubern und mit SKU oder EAN vergleichen. Handscanner
 * tippen wie eine Tastatur und schicken Enter; die Kamera liefert den Text des Barcodes.
 */

/** Steuerzeichen und Leerraum am Rand weg, höchstens 64 Zeichen; leer = nichts Brauchbares */
export function cleanCode(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 64);
}

const digitsOnly = (s: string) => (/^\d{6,14}$/.test(s) ? s.replace(/^0+/, "") : null);

/**
 * Passt der Code zu dieser Variante? SKU ohne Groß/Klein; EAN auch mit oder ohne führende Nullen
 * (UPC-A mit 12 Stellen = EAN-13 mit führender 0).
 */
export function codeMatches(code: string, item: { sku: string; ean?: string | null }): boolean {
  const c = cleanCode(code);
  if (!c) return false;
  if (item.sku && item.sku.toLowerCase() === c.toLowerCase()) return true;
  if (!item.ean) return false;
  if (item.ean === c) return true;
  const a = digitsOnly(c);
  return a !== null && a === digitsOnly(item.ean);
}

/** Erste passende Zeile, bevorzugt eine, die noch nicht voll ist (gleicher Artikel zweimal) */
export function pickLine<T extends { sku: string; ean?: string | null }>(
  code: string,
  lines: readonly T[],
  isFull: (line: T) => boolean = () => false,
): T | null {
  const matching = lines.filter((l) => codeMatches(code, l));
  return matching.find((l) => !isFull(l)) ?? matching[0] ?? null;
}
