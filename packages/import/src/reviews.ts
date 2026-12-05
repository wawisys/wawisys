import { createHash } from "node:crypto";
import type { ImportProblem, ReviewImportItem } from "@wawisys/db";
import {
  MAX_REVIEW_PHOTOS,
  REVIEW_BODY_MAX,
  REVIEW_REPLY_MAX,
  REVIEW_TITLE_MAX,
} from "@wawisys/db/reviews";
import type { ReviewImportMapping, ReviewSource } from "./review-fields.js";
import { htmlToText } from "./shopify.js";

/*
 * Bewertungs-Umzug (Sprint R3, Schritt 3): Tabelle aus Judge.me, Shopify Product Reviews oder
 * WooCommerce in Bewertungen umwandeln. WooCommerce führt Antworten des Shops als eigene Zeilen
 * mit Eltern-Nummer – sie landen als Antwort an der Bewertung. Was sich nicht lesen lässt, steht
 * mit Zeilennummer in `problems`.
 */

export interface BuiltReviews {
  items: ReviewImportItem[];
  /** Bei der Quelle gelöscht (Papierkorb) – zieht nicht um */
  skipped: number;
  problems: ImportProblem[];
}

const SPAM = "Werbung oder Spam";

type Status = Pick<ReviewImportItem, "status" | "flag"> | "skip";

/** curated (Judge.me), state (Shopify), comment_approved (WooCommerce) */
export function parseReviewStatus(text: string): Status | null {
  const t = text.trim().toLowerCase();
  if (["", "ok", "1", "published", "approved", "true", "yes", "ja", "veröffentlicht"].includes(t))
    return { status: "published", flag: null };
  if (
    ["not-yet", "notyet", "0", "pending", "unpublished", "flagged", "hold", "false", "no"].includes(
      t,
    )
  )
    return { status: "pending", flag: null };
  if (t === "spam") return { status: "hidden", flag: SPAM };
  if (t === "trash" || t === "deleted") return "skip";
  return null;
}

export function parseReviewRating(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 1 && r <= 5 ? r : null;
}

/**
 * Zeitpunkt aus „2024-05-01 12:34:56 UTC“, ISO mit oder ohne Zone (ohne gilt UTC),
 * „01.05.2024 [12:34]“ oder „05/01/2024“ (US, wie Shopify). Unlesbar = null.
 */
export function parseReviewDate(text: string): Date | null {
  const t = text.trim();
  if (!t) return null;
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(t);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(t);
  let date: Date;
  if (de) date = new Date(Date.UTC(+de[3]!, +de[2]! - 1, +de[1]!, +(de[4] ?? 12), +(de[5] ?? 0)));
  else if (us)
    date = new Date(Date.UTC(+us[3]!, +us[1]! - 1, +us[2]!, +(us[4] ?? 12), +(us[5] ?? 0)));
  else {
    let iso = t
      .replace(/\s+UTC$/i, "Z")
      .replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T")
      .replace(/\s*([+-]\d{2}):?(\d{2})$/, "$1:$2");
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) iso += "T12:00:00Z";
    else if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(iso)) iso += "Z";
    date = new Date(iso);
  }
  const time = date.getTime();
  // Vor 2000 oder mehr als einen Tag in der Zukunft: eher ein Lesefehler
  if (!Number.isFinite(time) || time < Date.UTC(2000, 0, 1) || time > Date.now() + 86_400_000)
    return null;
  return date;
}

function parseBool(text: string): boolean {
  return ["1", "true", "yes", "ja", "y", "x", "verified", "verified buyer", "verifiziert"].includes(
    text.trim().toLowerCase(),
  );
}

/** Handle aus „merino-schal“ oder einer ganzen Adresse („…/products/merino-schal?variant=1“) */
function parseHandle(text: string): string | undefined {
  const t = text.trim().split(/[?#]/)[0]!.replace(/\/+$/, "");
  const last = t.split("/").at(-1)?.trim().toLowerCase();
  return last || undefined;
}

function parsePictures(text: string): string[] {
  return text
    .split(/[\s,|;]+/)
    .map((u) => u.trim())
    .filter((u) => /^https:\/\/[^\s]+$/i.test(u))
    .slice(0, MAX_REVIEW_PHOTOS);
}

function parseEmail(text: string): string | null {
  const e = text.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200 ? e : null;
}

function cleanText(text: string, max: number): string {
  const t = /<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(text) ? htmlToText(text) : text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const filled = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

export function buildReviews(
  rows: string[][],
  mapping: ReviewImportMapping,
  source: ReviewSource | null,
): BuiltReviews {
  const cell = (row: string[], field: keyof ReviewImportMapping) => {
    const i = mapping[field];
    return i === undefined ? "" : (row[i] ?? "").trim();
  };
  const prefix = source ?? "csv";
  const problems: ImportProblem[] = [];
  const items: ReviewImportItem[] = [];
  const byId = new Map<string, ReviewImportItem>();
  const refs = new Set<string>();
  const replies: { row: number; parent: string; body: string; date: Date | null }[] = [];
  let skipped = 0;

  rows.forEach((row, index) => {
    const line = index + 2;
    const id = cell(row, "id");
    const parent = cell(row, "parentId");
    const rawBody = cell(row, "body");
    if (parent && parent !== "0") {
      replies.push({
        row: line,
        parent,
        body: cleanText(rawBody, REVIEW_REPLY_MAX),
        date: parseReviewDate(cell(row, "date")),
      });
      return;
    }
    const status = parseReviewStatus(cell(row, "status"));
    if (status === "skip") {
      skipped++;
      return;
    }
    if (!status) {
      problems.push({ row: line, message: `Unbekannter Status „${cell(row, "status")}“.` });
      return;
    }
    const rating = parseReviewRating(cell(row, "rating"));
    if (rating === null) {
      problems.push({ row: line, message: "Sterne fehlen oder liegen nicht zwischen 1 und 5." });
      return;
    }
    const body = cleanText(rawBody, REVIEW_BODY_MAX);
    const title = cleanText(cell(row, "title"), REVIEW_TITLE_MAX);
    if (!body && !title) {
      problems.push({ row: line, message: "Ohne Text und Überschrift." });
      return;
    }
    const rawDate = cell(row, "date");
    const date = parseReviewDate(rawDate);
    if (rawDate && !date) {
      problems.push({ row: line, message: `Datum „${rawDate}“ nicht lesbar.` });
      return;
    }
    const product = {
      externalId: filled(cell(row, "productId")),
      sku: filled(cell(row, "sku")),
      handle: parseHandle(cell(row, "handle")),
      title: filled(cell(row, "productTitle")),
    };
    if (!product.externalId && !product.sku && !product.handle && !product.title) {
      problems.push({ row: line, message: "Ohne Angabe zum Artikel." });
      return;
    }
    const email = parseEmail(cell(row, "email"));
    const reply = cleanText(cell(row, "reply"), REVIEW_REPLY_MAX);
    // Ohne Nummer der Quelle: Prüfsumme über das, was die Bewertung ausmacht
    const ref = id
      ? `${prefix}:${id}`
      : `${prefix}:h:${createHash("sha256")
          .update(JSON.stringify([product, email, rawDate, rating, title, body, cell(row, "name")]))
          .digest("hex")
          .slice(0, 32)}`;
    if (refs.has(ref)) {
      problems.push({ row: line, message: "Doppelt in der Datei." });
      return;
    }
    const item: ReviewImportItem = {
      row: line,
      ref,
      product,
      rating,
      title,
      body,
      name: cleanText(cell(row, "name"), 80) || "Anonym",
      email,
      date,
      ...status,
      verified: parseBool(cell(row, "verified")),
      reply: reply || null,
      replyDate: parseReviewDate(cell(row, "replyDate")),
      pictures: parsePictures(cell(row, "pictures")),
    };
    items.push(item);
    refs.add(ref);
    if (id) byId.set(id, item);
  });

  for (const r of replies) {
    const parent = byId.get(r.parent);
    if (!parent) {
      problems.push({ row: r.row, message: "Antwort ohne zugehörige Bewertung." });
      continue;
    }
    if (!r.body) continue;
    // Mehrere Antworten: die erste zählt
    if (!parent.reply) {
      parent.reply = r.body;
      parent.replyDate = r.date;
    }
  }
  problems.sort((a, b) => a.row - b.row);
  return { items, skipped, problems };
}
