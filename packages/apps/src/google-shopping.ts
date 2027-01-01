import type { FeedProduct } from "@wawisys/db";
import { plainText, validGtin, imageUrl, type FeedSkip } from "./chatgpt-ads";

/*
 * App „Google Shopping“ – reine Logik ohne Datenbank: Produktfeed als XML (RSS 2.0 mit
 * g:-Attributen) für Google Merchant Center. Dasselbe Format lesen Meta (Katalog für Facebook
 * und Instagram), Pinterest und Microsoft Merchant Center. Spezifikation:
 * support.google.com/merchants/answer/7052112. Versandkosten stellt der Händler im Merchant
 * Center ein (Len, 30.12.) – der Feed nennt nur das Versandgewicht, wenn es eingetragen ist.
 */

export const GOOGLE_SHOPPING_APP_ID = "google-shopping";

export interface GoogleFeedContext {
  /** Basis der Shop-Links, z. B. https://studioluy.de (ohne / am Ende) */
  shopOrigin: string;
  /** Basis der Bilder (/media liegt immer am Host, auch im Pfad-Modus) */
  mediaOrigin: string;
  shopName: string;
  currency?: string;
}

/** Ein Eintrag im Feed: Attributname (ohne „g:“) → Wert; Listen für Mehrfach-Attribute */
export type GoogleItem = Record<string, string | string[]>;

export interface GoogleFeedResult {
  items: GoogleItem[];
  /** Artikel (nicht Varianten), die geprüft wurden */
  products: number;
  /** Bewusst nicht im Feed: nur für Mitglieder, nur im Abo, Abo-Box */
  excluded: FeedSkip[];
  /** Wegen fehlender Pflichtangaben übersprungen */
  skipped: FeedSkip[];
  /** Im Feed, aber ohne Marke – Google meldet das als Hinweis */
  withoutBrand: number;
}

/** 3900 → „39.00 EUR“ */
const price = (cents: number, currency: string) => `${(cents / 100).toFixed(2)} ${currency}`;

/** Zeitpunkt als ISO 8601 in UTC auf die Minute, z. B. „2027-01-02T07:00Z“ */
const isoMinute = (value: string) => `${new Date(value).toISOString().slice(0, 16)}Z`;

/** Optionsnamen, die Google als Variantenmerkmal kennt */
const VARIANT_ATTRIBUTES: Record<string, string> = {
  farbe: "color",
  color: "color",
  größe: "size",
  groesse: "size",
  grösse: "size",
  size: "size",
  material: "material",
  muster: "pattern",
  pattern: "pattern",
};

/** Einheiten des Grundpreises in Googles Schreibweise */
const UNITS: Record<string, { unit: string; base: string }> = {
  g: { unit: "g", base: "1 kg" },
  kg: { unit: "kg", base: "1 kg" },
  ml: { unit: "ml", base: "1 l" },
  l: { unit: "l", base: "1 l" },
  m: { unit: "m", base: "1 m" },
  m2: { unit: "sqm", base: "1 sqm" },
};

/** Tausendstel → „0.75“ (Punkt, ohne unnötige Nullen) */
const decimal = (thousandths: number) => String(Number((thousandths / 1000).toFixed(3)));

/**
 * Feed-Einträge: einer je Variante, Varianten eines Artikels mit gemeinsamer item_group_id und
 * eigenem Link (?variante=SKU – die Seite wählt sie vor, damit Preis und Verfügbarkeit passen).
 * Bilder der Variante zuerst, sonst die des Artikels. Lieferbar = Bestand > 0 (ohne Versand immer).
 */
export function buildGoogleFeed(products: FeedProduct[], ctx: GoogleFeedContext): GoogleFeedResult {
  const currency = ctx.currency ?? "EUR";
  const result: GoogleFeedResult = {
    items: [],
    products: products.length,
    excluded: [],
    skipped: [],
    withoutBrand: 0,
  };
  for (const p of products) {
    const reason = p.membersOnly
      ? "Nur für Mitglieder"
      : p.subscriptionOnly
        ? "Nur im Abo erhältlich"
        : p.box
          ? "Abo-Box"
          : null;
    if (reason) {
      result.excluded.push({ title: p.title, reason });
      continue;
    }
    if (p.variants.length === 0) {
      result.skipped.push({ title: p.title, reason: "Keine Variante mit Preis" });
      continue;
    }
    const productImages = p.images.filter((i) => !i.variantId);
    const many = p.variants.length > 1;
    for (const v of p.variants) {
      const label = many ? Object.values(v.optionValues).filter(Boolean).join(" / ") : "";
      const title = label ? `${p.title} – ${label}` : p.title;
      const own = p.images.filter((i) => i.variantId === v.id);
      const images = own.length + productImages.length > 0 ? [...own, ...productImages] : p.images;
      if (images.length === 0) {
        result.skipped.push({ title, reason: "Kein Bild" });
        continue;
      }
      if (v.priceGross <= 0) {
        result.skipped.push({ title, reason: "Preis 0 €" });
        continue;
      }
      const [main, ...more] = images;
      const gtin = validGtin(v.ean) ? v.ean : null;
      const item: GoogleItem = {
        id: v.sku,
        title: title.slice(0, 150),
        description: plainText(p.description) || p.title,
        link: `${ctx.shopOrigin}/produkt/${p.slug}${many ? `?variante=${encodeURIComponent(v.sku)}` : ""}`,
        image_link: imageUrl(ctx.mediaOrigin, main!),
        availability: p.delivery === "none" || v.stock > 0 ? "in_stock" : "out_of_stock",
        price: price(v.priceGross, currency),
        condition: "new",
      };
      // Befristeter Rabatt (Sprint M19): Rabattpreis mit Zeitraum, der normale Preis bleibt price
      if (v.sale && v.sale.price > 0 && v.sale.price < v.priceGross) {
        item.sale_price = price(v.sale.price, currency);
        item.sale_price_effective_date = `${isoMinute(v.sale.startsAt)}/${isoMinute(v.sale.endsAt)}`;
      }
      if (more.length > 0)
        item.additional_image_link = more.slice(0, 10).map((i) => imageUrl(ctx.mediaOrigin, i));
      if (p.brand) item.brand = p.brand;
      else result.withoutBrand++;
      // Ohne GTIN (EAN) sagt der Feed das ausdrücklich – sonst lehnt Google Markenware eher ab
      if (gtin) item.gtin = gtin;
      else item.identifier_exists = "no";
      if (many) {
        item.item_group_id = p.id;
        for (const [name, value] of Object.entries(v.optionValues)) {
          const attribute = VARIANT_ATTRIBUTES[name.trim().toLowerCase()];
          if (attribute && value && !item[attribute]) item[attribute] = value.slice(0, 100);
        }
      }
      if (p.category) item.product_type = p.category;
      const unit = v.contentUnit ? UNITS[v.contentUnit] : undefined;
      if (unit && v.contentAmount) {
        item.unit_pricing_measure = `${decimal(v.contentAmount)} ${unit.unit}`;
        item.unit_pricing_base_measure = unit.base;
      }
      if (v.weight) item.shipping_weight = `${v.weight} g`;
      result.items.push(item);
    }
  }
  return result;
}

/** Für XML: Sonderzeichen maskieren, unzulässige Steuerzeichen entfernen */
export function xmlText(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

/** RSS 2.0 mit Google-Namensraum, UTF-8 */
export function googleFeedXml(items: GoogleItem[], ctx: GoogleFeedContext): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "<channel>",
    `<title>${xmlText(ctx.shopName)}</title>`,
    `<link>${xmlText(ctx.shopOrigin)}</link>`,
    `<description>${xmlText(`Produkte von ${ctx.shopName}`)}</description>`,
  ];
  for (const item of items) {
    lines.push("<item>");
    for (const [name, value] of Object.entries(item)) {
      for (const v of Array.isArray(value) ? value : [value])
        lines.push(`<g:${name}>${xmlText(v)}</g:${name}>`);
    }
    lines.push("</item>");
  }
  lines.push("</channel>", "</rss>", "");
  return lines.join("\n");
}
