/*
 * Regeln für Artikel und Varianten ohne Datenbank – laufen auch im Browser (Export
 * "@wawisys/db/catalog"). Preise immer als ganze Cent, nie als Gleitkommazahl.
 */

export interface ProductOption {
  name: string;
  values: string[];
}

export type OptionValues = Record<string, string>;

export const TAX_RATES = [19, 7, 0] as const;
export type TaxRate = (typeof TAX_RATES)[number];

/** Lieferart eines Artikels (S8): Versand mit Bestand oder ohne beides (Mitgliedschaft) */
export const PRODUCT_DELIVERIES = { ship: "Wird versendet", none: "Ohne Versand" } as const;
export type ProductDelivery = keyof typeof PRODUCT_DELIVERIES;
/** Bestand von Artikeln ohne Lager – genug für jeden Korb */
export const UNLIMITED_STOCK = 9999;

export const MAX_OPTIONS = 3;
export const MAX_VARIANTS = 100;
/** Marke am Artikel: Obergrenze des Feldes */
export const BRAND_MAX = 80;
/** Herstellernummern (OE-Vergleichsnummern) und Gerätemodelle je Artikel */
export const PART_NUMBERS_MAX = 40;
export const PART_NUMBER_CHARS = 60;
/** Weitere Suchwörter je Artikel (Shopsuche, für Kunden unsichtbar) */
export const SEARCH_KEYWORDS_MAX = 300;

/** Kategorietext (Sprint Q11): kurze Einleitung oben, ausführlicher Text unter den Artikeln */
export const CATEGORY_INTRO_MAX = 300;
export const CATEGORY_TEXT_MAX = 20_000;

/** Eingabefeld → Liste: je Zeile, Komma oder Semikolon ein Eintrag, ohne Leere und Doppelte */
export function splitPartNumbers(input: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of input.split(/[\n,;]+/)) {
    const value = raw.replace(/\s+/g, " ").trim();
    const key = value.toLowerCase();
    if (value && !seen.has(key)) {
      seen.add(key);
      result.push(value);
    }
  }
  return result;
}

/**
 * „19,99“, „19.99“, „1.299,00“, „19“ → Cent. null bei ungültiger Eingabe.
 * Komma ist das Dezimaltrennzeichen; ein Punkt gilt nur dann als Dezimalpunkt, wenn kein Komma
 * vorkommt und danach höchstens zwei Ziffern stehen.
 */
export function parsePrice(input: string): number | null {
  let value = input.trim().replace(/\s|€/g, "");
  if (value === "") return null;
  if (value.includes(",")) {
    value = value.replace(/\./g, "").replace(",", ".");
  } else if (/\.\d{3}(\.|$)/.test(value)) {
    value = value.replace(/\./g, "");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [euros, cents = ""] = value.split(".");
  const result = Number(euros) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const plainFormat = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 1999 → „19,99 €“ */
export function formatPrice(cents: number): string {
  return euroFormat.format(cents / 100);
}

/** 1999 → „19,99“ (für Eingabefelder) */
export function formatPriceInput(cents: number): string {
  return plainFormat.format(cents / 100).replace(/\./g, "");
}

/** GTIN-8, GTIN-12 (UPC), GTIN-13 (EAN) und GTIN-14 mit Prüfziffer. */
export function isValidEan(input: string): boolean {
  const digits = input.trim();
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Von rechts: abwechselnd ×3 und ×1
    const weight = (body.length - i) % 2 === 1 ? 3 : 1;
    sum += Number(body[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** Leere Namen und Werte entfernen, doppelte Werte zusammenfassen, Leerraum kürzen. */
export function normalizeOptions(options: ProductOption[]): ProductOption[] {
  const result: ProductOption[] = [];
  for (const option of options) {
    const name = option.name.trim();
    const values = [...new Set(option.values.map((v) => v.trim()).filter(Boolean))];
    if (name && values.length > 0 && !result.some((o) => o.name === name)) {
      result.push({ name, values });
    }
  }
  return result;
}

/** Alle Kombinationen: Größe S/M × Farbe Blau/Rot → 4 Varianten. Ohne Optionen genau eine. */
export function combinations(options: ProductOption[]): OptionValues[] {
  let result: OptionValues[] = [{}];
  for (const option of options) {
    result = result.flatMap((combo) =>
      option.values.map((value) => ({ ...combo, [option.name]: value })),
    );
  }
  return result;
}

/** Schlüssel einer Kombination in der Reihenfolge der Optionen, z. B. „M / Blau“. */
export function variantLabel(values: OptionValues, options: ProductOption[]): string {
  return options.map((o) => values[o.name] ?? "–").join(" / ");
}

export function variantKey(values: OptionValues, options: ProductOption[]): string {
  return JSON.stringify(options.map((o) => values[o.name] ?? null));
}

/** Vorschlag für die SKU einer Variante: Basis + Werte, z. B. „SHIRT-M-BLAU“. */
export function suggestSku(base: string, values: OptionValues, options: ProductOption[]): string {
  const parts = [base, ...options.map((o) => values[o.name] ?? "")]
    .map((p) =>
      p
        .toUpperCase()
        .replaceAll("Ä", "AE")
        .replaceAll("Ö", "OE")
        .replaceAll("Ü", "UE")
        .replaceAll("ß", "SS")
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-+|-+$/g, ""),
    )
    .filter(Boolean);
  return parts.join("-");
}

/*
 * Grundpreis (PAngV § 4, KI Automat Sprint 1): Inhalt je Variante, z. B. „250 g“ oder „0,75 l“.
 * Gespeichert als Tausendstel der eingegebenen Einheit (ganze Zahl), damit „0,75 l“ genau bleibt.
 */

export const CONTENT_UNITS = ["g", "kg", "ml", "l", "m", "m2"] as const;
export type ContentUnit = (typeof CONTENT_UNITS)[number];

export interface VariantContent {
  /** Inhalt in Tausendsteln der Einheit: 250 g = 250000, 0,75 l = 750 */
  amount: number;
  unit: ContentUnit;
}

/** Einheit des Grundpreises und Faktor von der eingegebenen Einheit dorthin */
const BASE_UNITS: Record<ContentUnit, { label: string; perBase: number }> = {
  g: { label: "kg", perBase: 1000 },
  kg: { label: "kg", perBase: 1 },
  ml: { label: "l", perBase: 1000 },
  l: { label: "l", perBase: 1 },
  m: { label: "m", perBase: 1 },
  m2: { label: "m²", perBase: 1 },
};

const UNIT_ALIASES: Record<string, ContentUnit> = {
  g: "g",
  gr: "g",
  gramm: "g",
  kg: "kg",
  kilo: "kg",
  kilogramm: "kg",
  ml: "ml",
  milliliter: "ml",
  l: "l",
  liter: "l",
  ltr: "l",
  m: "m",
  meter: "m",
  m2: "m2",
  "m²": "m2",
  qm: "m2",
};

/** Größter Inhalt: 1.000.000 Einheiten (Tausendstel passen in eine ganze Zahl) */
const MAX_CONTENT = 1_000_000_000;

/**
 * „250 g“, „0,75 l“, „1.5kg“, „2 m²“ → Inhalt; null = leer (kein Grundpreis);
 * "invalid" = nicht lesbar.
 */
export function parseVariantContent(input: string): VariantContent | null | "invalid" {
  const value = input.trim().toLowerCase();
  if (value === "") return null;
  const match = /^(\d{1,7})(?:[.,](\d{1,3}))?\s*([a-zäöü²2]+)\.?$/.exec(value);
  if (!match) return "invalid";
  const unit = UNIT_ALIASES[match[3]!];
  if (!unit) return "invalid";
  const amount = Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
  if (amount <= 0 || amount > MAX_CONTENT) return "invalid";
  return { amount, unit };
}

const amountFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });

/** { 750, "l" } → „0,75 l“; { 250000, "g" } → „250 g“ */
export function formatContent(content: VariantContent): string {
  const unit = content.unit === "m2" ? "m²" : content.unit;
  return `${amountFormat.format(content.amount / 1000)} ${unit}`;
}

/** Inhalt aus den Spalten der Variante; unvollständig = kein Inhalt */
export function variantContent(
  amount: number | null | undefined,
  unit: string | null | undefined,
): VariantContent | null {
  if (!amount || !unit || !(CONTENT_UNITS as readonly string[]).includes(unit)) return null;
  return { amount, unit: unit as ContentUnit };
}

/** Grundpreis in Cent je Basiseinheit (kg, l, m, m²), kaufmännisch gerundet */
export function unitPrice(
  priceGross: number,
  content: VariantContent,
): { cents: number; base: string } {
  const { label, perBase } = BASE_UNITS[content.unit];
  // Preis je Basiseinheit = Preis × 1000 × perBase / Inhalt (in Tausendsteln)
  const cents = Math.round((priceGross * 1000 * perBase) / content.amount);
  return { cents, base: label };
}

/** „12,50 € / 1 kg“; null ohne Inhalt */
export function formatUnitPrice(priceGross: number, content: VariantContent | null): string | null {
  if (!content) return null;
  const { cents, base } = unitPrice(priceGross, content);
  return `${formatPrice(cents)} / 1 ${base}`;
}

/** Art des Datums auf der Packung (KI Automat Sprint 1) */
export const EXPIRY_TYPES = {
  best_before: "Mindesthaltbarkeitsdatum (MHD)",
  use_by: "Verbrauchsdatum",
} as const;
export type ExpiryType = keyof typeof EXPIRY_TYPES;

/** Text vor dem Datum, wie auf der Packung */
export function expiryLabel(type: ExpiryType): string {
  return type === "use_by" ? "Zu verbrauchen bis" : "Mindestens haltbar bis";
}

/** Videos in der Artikelgalerie (Sprint Q10): YouTube, Vimeo oder eine eigene Datei */
export type ProductVideoKind = "youtube" | "vimeo" | "file";
export const MAX_VIDEOS_PER_PRODUCT = 5;
/** Eigene Videodatei: höchstens 50 MB, MP4 oder WebM */
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_FILE_TYPES = { mp4: "video/mp4", webm: "video/webm" } as const;
export type VideoFileExt = keyof typeof VIDEO_FILE_TYPES;

/**
 * Bilder und Videos zu einer Galerie mischen (beide nach `position`). Das Titelbild bleibt ein
 * Bild: Steht vorn ein Video, rückt das erste Bild davor (wie `reorderProductMedia`).
 */
export function mergeGallery<I extends { position: number }, V extends { position: number }>(
  images: I[],
  videos: V[],
): ({ type: "image"; item: I } | { type: "video"; item: V })[] {
  const all = [
    ...images.map((item) => ({ type: "image" as const, item })),
    ...videos.map((item) => ({ type: "video" as const, item })),
  ].sort((a, b) => a.item.position - b.item.position || (a.type === "image" ? -1 : 1));
  const first = all.findIndex((e) => e.type === "image");
  if (first > 0) all.unshift(...all.splice(first, 1));
  return all;
}
