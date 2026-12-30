import { createHash } from "node:crypto";
import { z } from "zod";
import type { FeedProduct, FeedVariant } from "@wawisys/db";

/*
 * App „ChatGPT Ads“ – reine Logik ohne Datenbank (nur serverseitig, nutzt node:crypto):
 *  - Produktfeed im OpenAI-Produktschema (developers.openai.com/commerce/specs/file-upload/products)
 *  - Event „order_created“ für die Conversions API (developers.openai.com/ads/conversions-api)
 *  - Pixel-Snippets (developers.openai.com/ads/measurement-pixel)
 * Nachbau der WordPress-Plugins „ChatGPT Product Feed“ und „OpenAI Ads – Conversions“ (Studio Luy).
 */

export const OPENAI_EVENTS_URL = "https://bzr.openai.com/v1/events";
export const OPENAI_PIXEL_SDK = "https://bzrcdn.openai.com/sdk/oaiq.min.js";
export const INTEGRATION_SOURCE = "wawisys";

/* --------------------------------- Einstellungen --------------------------------- */

const bool = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** Formular der Einstellungsseite (Checkboxen kommen als „on“ oder fehlen) */
export const chatgptAdsFormSchema = z.object({
  feedEnabled: bool,
  feedBrand: z.string().trim().max(70, "Höchstens 70 Zeichen.").default(""),
  conversionsEnabled: bool,
  pixelId: z
    .string()
    .trim()
    .max(64, "Die Pixel-ID ist zu lang.")
    .regex(/^[A-Za-z0-9_-]*$/, "Die Pixel-ID enthält ungültige Zeichen."),
  pixelOrder: bool,
  serverEnabled: bool,
  /** Leer = gespeicherten Schlüssel behalten */
  apiKey: z
    .string()
    .trim()
    .max(500, "Der API-Schlüssel ist zu lang.")
    .regex(/^[\x21-\x7e]*$/, "Der API-Schlüssel enthält ungültige Zeichen.")
    .default(""),
  deleteApiKey: bool,
  sendOn: z
    .array(z.enum(["new", "paid", "shipped"]))
    .min(1, "Wähle mindestens einen Status, bei dem gesendet wird."),
  validateOnly: bool,
  consentRequired: bool,
  consentCategory: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/, "Schlüssel der Kategorie: a–z, 0–9, - oder _"),
});
export type ChatgptAdsForm = z.output<typeof chatgptAdsFormSchema>;

/* ---------------------------------- Produktfeed ---------------------------------- */

/** Spalten in fester Reihenfolge – Namen wie im OpenAI-Produktschema */
export const FEED_COLUMNS = [
  "item_id",
  "group_id",
  "listing_has_variations",
  "variant_dict",
  "title",
  "description",
  "url",
  "brand",
  "seller_name",
  "seller_url",
  "image_url",
  "additional_image_urls",
  "availability",
  "price",
  "gtin",
  "review_count",
  "star_rating",
  "condition",
  "product_category",
  "is_ads_eligible",
  "ads_metadata",
  "return_policy",
  "seller_privacy_policy",
  "seller_tos",
] as const;
export type FeedColumn = (typeof FEED_COLUMNS)[number];
export type FeedRow = Record<FeedColumn, string>;

export interface FeedContext {
  /** Basis der Shop-Links, z. B. https://studioluy.de (ohne / am Ende) */
  shopOrigin: string;
  /** Basis der Bilder (/media liegt immer am Host, auch im Pfad-Modus) */
  mediaOrigin: string;
  brand: string;
  sellerName: string;
  currency?: string;
}

export interface FeedSkip {
  title: string;
  reason: string;
}

export interface FeedResult {
  rows: FeedRow[];
  /** Artikel (nicht Varianten), die geprüft wurden */
  products: number;
  /** Bewusst nicht im Feed: nur für Mitglieder, nur im Abo, Abo-Box */
  excluded: FeedSkip[];
  /** Wegen fehlender Pflichtangaben übersprungen */
  skipped: FeedSkip[];
}

/** 3900 → „39.00 EUR“ (Punkt, keine Tausender) */
export function money(cents: number, currency = "EUR"): string {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

/** Prüfziffer von EAN-8, UPC-A, EAN-13 und GTIN-14 */
export function validGtin(code: string | null): code is string {
  if (!code || !/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Beschreibung als reiner Text (Markdown/HTML-Reste raus, Leerraum zusammengefasst) */
export function plainText(text: string, max = 5000): string {
  const plain = text
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_#>`]+/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

export function imageUrl(origin: string, image: { basePath: string; widths: number[] }): string {
  const sorted = [...image.widths].sort((a, b) => a - b);
  const width = sorted.filter((w) => w <= 1600).pop() ?? sorted[0];
  return `${origin}/media/${image.basePath}-${width}.webp`;
}

function variantLabel(v: FeedVariant): string {
  return Object.values(v.optionValues).filter(Boolean).join(" / ");
}

/**
 * Feed-Zeilen: eine je Variante, Varianten eines Artikels mit gemeinsamer group_id. Bilder der
 * Variante zuerst, sonst die des Artikels. Lieferbar = Bestand > 0 (ohne Versand immer).
 */
export function buildFeed(products: FeedProduct[], ctx: FeedContext): FeedResult {
  const currency = ctx.currency ?? "EUR";
  const result: FeedResult = { rows: [], products: products.length, excluded: [], skipped: [] };
  const legal = (path: string) => `${ctx.shopOrigin}/${path}`;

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
      const label = many ? variantLabel(v) : "";
      const title = label ? `${p.title} – ${label}` : p.title;
      const own = p.images.filter((i) => i.variantId === v.id);
      const images = [...own, ...productImages];
      const fallback = images.length > 0 ? images : p.images;
      if (fallback.length === 0) {
        result.skipped.push({ title, reason: "Kein Bild" });
        continue;
      }
      if (v.priceGross <= 0) {
        result.skipped.push({ title, reason: "Preis 0 €" });
        continue;
      }
      const [main, ...more] = fallback;
      const meta: Record<string, string> = {};
      if (p.category) meta.product_line = p.category;
      meta.custom_label_1 = "regular";
      result.rows.push({
        item_id: v.sku,
        group_id: many ? p.id : "",
        listing_has_variations: many ? "true" : "",
        variant_dict: many && label ? JSON.stringify(v.optionValues) : "",
        title: title.slice(0, 150),
        description: plainText(p.description) || p.title,
        url: `${ctx.shopOrigin}/produkt/${p.slug}`,
        brand: p.brand || ctx.brand,
        seller_name: ctx.sellerName,
        seller_url: ctx.shopOrigin,
        image_url: imageUrl(ctx.mediaOrigin, main!),
        additional_image_urls: more
          .slice(0, 9)
          .map((i) => imageUrl(ctx.mediaOrigin, i))
          .join(","),
        availability: p.delivery === "none" || v.stock > 0 ? "in_stock" : "out_of_stock",
        price: money(v.priceGross, currency),
        gtin: validGtin(v.ean) ? v.ean : "",
        // Bewertungen gelten für den ganzen Artikel: jede Variante trägt dieselben Werte (R5)
        review_count: p.reviews ? String(p.reviews.count) : "",
        star_rating: p.reviews ? p.reviews.average.toFixed(2) : "",
        condition: "new",
        product_category: p.category ?? "",
        is_ads_eligible: "true",
        ads_metadata: JSON.stringify(meta),
        return_policy: legal("widerruf"),
        seller_privacy_policy: legal("datenschutz"),
        seller_tos: legal("agb"),
      });
    }
  }
  return result;
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV nach RFC 4180 mit Kopfzeile, UTF-8, Zeilenende CRLF */
export function feedToCsv(rows: FeedRow[]): string {
  const lines = [FEED_COLUMNS.join(",")];
  for (const row of rows) lines.push(FEED_COLUMNS.map((c) => csvCell(row[c] ?? "")).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

/* --------------------------------- Conversions API --------------------------------- */

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** E-Mail: getrimmt, klein geschrieben */
export function hashEmail(email: string): string {
  return sha256(email.trim().toLowerCase());
}

/** Name: klein, ohne Leerraum und ASCII-Satzzeichen */
export function hashName(name: string): string {
  return sha256(name.toLowerCase().replace(/[\s!-/:-@[-`{-~]/g, ""));
}

/**
 * Telefon: nur Ziffern mit Ländervorwahl, ohne „+“ und führende Nullen, 8–15 Stellen.
 * Deutsche Nummern ohne Vorwahl („0171…“) bekommen 49. Unbrauchbar → null.
 */
export function normalizePhone(phone: string | null, country = "DE"): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("00")) digits = digits.replace(/^00/, "");
  else if (!trimmed.startsWith("+") && digits.startsWith("0")) {
    const prefix = ({ DE: "49", AT: "43", CH: "41" } as Record<string, string>)[
      country.toUpperCase()
    ];
    if (!prefix) return null;
    digits = prefix + digits.replace(/^0+/, "");
  }
  digits = digits.replace(/^0+/, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export interface ConversionInput {
  /** Gleiche ID wie event_id des Pixels – OpenAI zählt die Bestellung nur einmal */
  eventId: string;
  timestampMs: number;
  sourceUrl: string;
  amount: number;
  currency: string;
  email: string;
  phone: string | null;
  name: string;
  postalCode: string;
  city: string;
  country: string;
  items: { sku: string; title: string; quantity: number }[];
  oppref: string | null;
  obref: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export function conversionEventId(orderId: string): string {
  return `wws-${orderId}`;
}

/** Ein Event „order_created“ im Format der Conversions API */
export function buildOrderEvent(input: ConversionInput) {
  const parts = input.name.trim().split(/\s+/);
  const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : (parts[0] ?? "");
  const last = parts.length > 1 ? parts[parts.length - 1]! : "";
  const phone = normalizePhone(input.phone, input.country);
  const user: Record<string, unknown> = {
    emails_sha256: [hashEmail(input.email)],
    ...(phone ? { phone_numbers_sha256: [sha256(phone)] } : {}),
    ...(first ? { first_names_sha256: [hashName(first)] } : {}),
    ...(last ? { last_names_sha256: [hashName(last)] } : {}),
    ...(input.postalCode ? { postal_codes: [input.postalCode] } : {}),
    ...(input.city ? { cities: [input.city] } : {}),
    ...(input.country ? { countries: [input.country.toUpperCase()] } : {}),
    ...(input.obref ? { obref: input.obref } : {}),
    ...(input.ipAddress ? { ip_address: input.ipAddress } : {}),
    ...(input.userAgent ? { user_agent: input.userAgent } : {}),
  };
  return {
    id: input.eventId,
    type: "order_created" as const,
    timestamp_ms: input.timestampMs,
    ...(input.oppref ? { oppref: input.oppref } : {}),
    source_url: input.sourceUrl,
    action_source: "web" as const,
    user,
    data: {
      type: "contents" as const,
      amount: input.amount,
      currency: input.currency,
      contents: input.items.map((i) => ({
        id: i.sku,
        name: i.title,
        content_type: "product",
        quantity: i.quantity,
      })),
    },
  };
}
export type OrderEvent = ReturnType<typeof buildOrderEvent>;

export function eventsBody(events: OrderEvent[], validateOnly: boolean) {
  return { validate_only: validateOnly, integration_source: INTEGRATION_SOURCE, events };
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  body: string;
  /** Später nochmal versuchen (Netzwerk, 429, 5xx) */
  retry: boolean;
}

/** An die Conversions API senden. Wirft nie; Antwort gekürzt fürs Protokoll. */
export async function sendEvents(
  pixelId: string,
  apiKey: string,
  body: ReturnType<typeof eventsBody>,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  try {
    const response = await fetchImpl(`${OPENAI_EVENTS_URL}?pid=${encodeURIComponent(pixelId)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = (await response.text()).slice(0, 1000);
    return {
      ok: response.ok,
      status: response.status,
      body: text,
      retry: response.status === 429 || response.status >= 500,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      body: error instanceof Error ? error.message : "Netzwerkfehler",
      retry: true,
    };
  }
}

/** Test-Event der Einstellungsseite – immer validate_only, zählt nie als Conversion */
export function testEvent(shopOrigin: string, now = Date.now()) {
  return buildOrderEvent({
    eventId: `wws-test-${now}`,
    timestampMs: now,
    sourceUrl: `${shopOrigin}/kasse`,
    amount: 3900,
    currency: "EUR",
    email: "test@example.com",
    phone: null,
    name: "Erika Mustermann",
    postalCode: "10115",
    city: "Berlin",
    country: "DE",
    items: [{ sku: "TEST-1", title: "Test-Artikel", quantity: 1 }],
    oppref: null,
    obref: null,
    ipAddress: null,
    userAgent: null,
  });
}

/* ----------------------------------- Pixel ----------------------------------- */

const js = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

/** Basiscode des Pixels (offizielles Snippet), lädt erst nach Einwilligung (ConsentScript) */
export function pixelBaseScript(pixelId: string): string {
  return (
    "(function(w,d,s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments)};q.q=[];w.oaiq=q;" +
    "var js=d.createElement(s);js.async=true;js.src=u;var f=d.getElementsByTagName(s)[0];" +
    `f.parentNode.insertBefore(js,f)})(window,document,"script",${js(OPENAI_PIXEL_SDK)});` +
    `oaiq("init",{pixelId:${js(pixelId)}});`
  );
}
