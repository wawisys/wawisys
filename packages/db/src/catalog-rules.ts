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
