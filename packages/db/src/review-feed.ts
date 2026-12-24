/*
 * Google-Feed für Produktbewertungen (Sprint R5), Schema 2.5
 * (https://developers.google.com/product-review-feeds/schema). Reihenfolge der Elemente wie im
 * XSD (xs:sequence). Google erwartet immer den vollen Feed – was fehlt, löscht Google –, Abruf
 * mindestens monatlich, Sterne erst ab 50 Bewertungen. Bewertungen mit Dankeschön-Rabatt sind
 * erlaubt, müssen aber als is_incentivized_review gekennzeichnet sein.
 */

import type { FeedReview } from "./queries/review-api.js";

export const REVIEW_FEED_VERSION = "2.5";
export const GOOGLE_MIN_REVIEWS = 50;

export interface ReviewFeedContext {
  /** Basis der Shop-Links, z. B. https://studioluy.de (ohne / am Ende) */
  shopOrigin: string;
  /** Basis der Bilder (/media liegt immer am Host, auch im Pfad-Modus) */
  mediaOrigin: string;
  shopName: string;
}

/** Text für XML: Sonderzeichen maskiert, Steuerzeichen raus (sonst ist das Dokument ungültig) */
export function xmlText(value: string): string {
  return [...value]
    .filter((c) => {
      const code = c.codePointAt(0)!;
      if (code === 0xfffe || code === 0xffff) return false;
      return code === 9 || code === 10 || code === 13 || code >= 32;
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Prüfziffer von EAN-8, UPC-A, EAN-13 und GTIN-14 */
export function isGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function imageUrl(origin: string, image: { basePath: string; widths: number[] }): string {
  const sorted = [...image.widths].sort((a, b) => a - b);
  const width = sorted.filter((w) => w <= 1600).pop() ?? sorted[0];
  return `${origin}/media/${image.basePath}-${width}.webp`;
}

const tag = (name: string, value: string, attrs = "") =>
  `<${name}${attrs}>${xmlText(value)}</${name}>`;

function reviewXml(r: FeedReview, ctx: ReviewFeedContext): string {
  const productUrl = `${ctx.shopOrigin}/produkt/${encodeURIComponent(r.product.slug)}`;
  const gtins = [...new Set(r.product.eans.filter(isGtin))];
  const skus = [...new Set(r.product.skus.filter(Boolean))];
  const ids = [
    gtins.length ? `<gtins>${gtins.map((g) => tag("gtin", g)).join("")}</gtins>` : "",
    skus.length ? `<skus>${skus.map((s) => tag("sku", s)).join("")}</skus>` : "",
  ].join("");
  // Inhalt ist Pflicht: ohne Text der Titel, sonst die Sterne in Worten
  const content = r.body.trim() || r.title.trim() || `${r.rating} von 5 Sternen`;
  return [
    "<review>",
    tag("review_id", r.id),
    "<reviewer>",
    r.anonymized ? tag("name", "Anonym", ' is_anonymous="true"') : tag("name", r.name),
    "</reviewer>",
    tag("review_language", "de"),
    tag("review_timestamp", r.publishedAt.toISOString()),
    r.title.trim() ? tag("title", r.title.trim()) : "",
    tag("content", content),
    tag("review_url", `${productUrl}#bewertungen`, ' type="group"'),
    r.photos.length
      ? `<reviewer_images>${r.photos
          .map(
            (p) => `<reviewer_image>${tag("url", imageUrl(ctx.mediaOrigin, p))}</reviewer_image>`,
          )
          .join("")}</reviewer_images>`
      : "",
    `<ratings>${tag("overall", String(r.rating), ' min="1" max="5"')}</ratings>`,
    "<products><product>",
    ids ? `<product_ids>${ids}</product_ids>` : "",
    tag("product_name", r.product.title),
    tag("product_url", productUrl),
    "</product></products>",
    tag("is_spam", "false"),
    tag("is_verified_purchase", r.verified ? "true" : "false"),
    tag("is_incentivized_review", r.incentivized ? "true" : "false"),
    // Bitte per Mail nach dem Versand = post_fulfillment; Formular im Shop = von sich aus
    r.source === "request"
      ? tag("collection_method", "post_fulfillment")
      : r.source === "shop"
        ? tag("collection_method", "unsolicited")
        : "",
    "</review>",
  ].join("");
}

/** Vollständiger Feed als XML (UTF-8) */
export function buildReviewFeed(reviews: FeedReview[], ctx: ReviewFeedContext): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<feed xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.google.com/shopping/reviews/schema/product/${REVIEW_FEED_VERSION}/product_reviews.xsd">`,
    tag("version", REVIEW_FEED_VERSION),
    `<publisher>${tag("name", ctx.shopName)}</publisher>`,
    reviews.length ? `<reviews>${reviews.map((r) => reviewXml(r, ctx)).join("\n")}</reviews>` : "",
    "</feed>",
    "",
  ].join("\n");
}
