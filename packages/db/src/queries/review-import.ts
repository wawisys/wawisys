import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  importRefs,
  products,
  redirects,
  reviewMedia,
  reviews,
  variants,
} from "../schema/index.js";
import type { ReviewImage } from "./reviews.js";

/*
 * Bewertungs-Umzug per CSV (Sprint R3, Schritt 3): Artikel zuordnen, Bewertungen übernehmen,
 * Export im Judge.me-Format. Alle Funktionen erwarten withTenant.
 */

/** Woran eine Zeile ihren Artikel erkennt – geprüft in dieser Reihenfolge */
export interface ReviewProductKey {
  /** Artikel-Nummer beim alten Shop (Shopify-ID, WooCommerce-Post-ID) */
  externalId?: string;
  sku?: string;
  handle?: string;
  title?: string;
}

export interface ReviewImportItem {
  /** Zeile in der Datei (1 = Kopfzeile) */
  row: number;
  ref: string;
  product: ReviewProductKey;
  rating: number;
  title: string;
  body: string;
  name: string;
  email: string | null;
  date: Date | null;
  status: "published" | "pending" | "hidden";
  /** Grund beim Verbergen */
  flag: string | null;
  verified: boolean;
  reply: string | null;
  replyDate: Date | null;
  pictures: string[];
}

export function productKeyLabel(key: ReviewProductKey): string {
  return key.handle ?? key.sku ?? key.externalId ?? key.title ?? "?";
}

/**
 * Artikel zu den Schlüsseln finden: alte Nummer (Shop-Umzug), SKU, Handle (Slug oder alte Adresse
 * als Weiterleitung), zuletzt ein eindeutiger Titel. Ergebnis je Zeile die Artikel-ID oder null.
 * `providers` begrenzt die alten Nummern auf diese Shop-Umzüge; leer = alle.
 */
export async function matchReviewProducts(
  tx: Tx,
  keys: ReviewProductKey[],
  providers: string[],
): Promise<(string | null)[]> {
  const uniq = (list: (string | undefined)[]) => [...new Set(list.filter((v): v is string => !!v))];
  const externalIds = uniq(keys.map((k) => k.externalId));
  const skus = uniq(keys.map((k) => k.sku));
  const handles = uniq(keys.map((k) => k.handle?.toLowerCase()));
  const titles = uniq(keys.map((k) => k.title?.toLowerCase()));

  const byExternal = new Map<string, string>();
  if (externalIds.length > 0) {
    const rows = await tx
      .select({ externalId: importRefs.externalId, id: importRefs.internalId })
      .from(importRefs)
      .where(
        and(
          eq(importRefs.kind, "product"),
          providers.length > 0 ? inArray(importRefs.provider, providers) : undefined,
          inArray(importRefs.externalId, externalIds),
        ),
      );
    for (const r of rows) byExternal.set(r.externalId, r.id);
  }

  const bySku = new Map<string, string>();
  if (skus.length > 0) {
    const rows = await tx
      .select({ sku: variants.sku, id: variants.productId })
      .from(variants)
      .where(inArray(variants.sku, skus));
    for (const r of rows) bySku.set(r.sku, r.id);
  }

  const byHandle = new Map<string, string>();
  if (handles.length > 0) {
    const rows = await tx
      .select({ slug: products.slug, id: products.id })
      .from(products)
      .where(inArray(products.slug, handles));
    for (const r of rows) byHandle.set(r.slug, r.id);
    // Alte Adressen aus dem Shop-Umzug: /products/<handle> (Shopify), /product/<handle> (Woo)
    const missing = handles.filter((h) => !byHandle.has(h));
    if (missing.length > 0) {
      const paths = missing.flatMap((h) => [`/products/${h}`, `/product/${h}`]);
      const moved = await tx
        .select({ fromPath: redirects.fromPath, id: products.id })
        .from(redirects)
        .innerJoin(products, sql`${redirects.toPath} = '/produkt/' || ${products.slug}`)
        .where(inArray(redirects.fromPath, paths));
      for (const r of moved) byHandle.set(r.fromPath.split("/").at(-1)!, r.id);
    }
  }

  const byTitle = new Map<string, string | null>();
  if (titles.length > 0) {
    const rows = await tx
      .select({ title: sql<string>`lower(${products.title})`, id: products.id })
      .from(products)
      .where(inArray(sql`lower(${products.title})`, titles));
    // Doppelte Titel sind nicht eindeutig – dann lieber nicht zuordnen
    for (const r of rows) byTitle.set(r.title, byTitle.has(r.title) ? null : r.id);
  }

  return keys.map(
    (k) =>
      (k.externalId && byExternal.get(k.externalId)) ||
      (k.sku && bySku.get(k.sku)) ||
      (k.handle && byHandle.get(k.handle.toLowerCase())) ||
      (k.title && byTitle.get(k.title.toLowerCase())) ||
      null,
  );
}

/** Welche Import-Kennungen schon übernommen sind */
export async function importedReviewRefs(tx: Tx, refs: string[]): Promise<Set<string>> {
  if (refs.length === 0) return new Set();
  const rows = await tx
    .select({ ref: reviews.importRef })
    .from(reviews)
    .where(inArray(reviews.importRef, refs));
  return new Set(rows.map((r) => r.ref!));
}

export type ReviewImportOutcome = "created" | "exists" | "email_taken";

/**
 * Eine Bewertung übernehmen – ohne Bestätigungsmail und ohne Hinweis an den Händler. Datum,
 * Status und Antwort kommen aus der Quelle; „verifiziert“ nur, wenn die Quelle es sagt.
 */
export async function importReview(
  tx: Tx,
  tenantId: string,
  productId: string,
  item: ReviewImportItem,
  importedFrom: string,
  images: ReviewImage[] = [],
  now = new Date(),
): Promise<ReviewImportOutcome> {
  const date = item.date ?? now;
  const email = item.email ?? `${item.ref.replace(/[^\w-]/g, "-").slice(0, 60)}@import.invalid`;
  const [taken] = await tx
    .select({ id: reviews.id, importRef: reviews.importRef })
    .from(reviews)
    .where(
      and(
        eq(reviews.productId, productId),
        eq(reviews.email, email),
        sql`${reviews.status} <> 'unconfirmed'`,
      ),
    );
  if (taken) return taken.importRef === item.ref ? "exists" : "email_taken";
  const [review] = await tx
    .insert(reviews)
    .values({
      tenantId,
      productId,
      email,
      name: item.name,
      rating: item.rating,
      title: item.title,
      body: item.body,
      status: item.status,
      flag: item.flag,
      verified: item.verified,
      source: "import",
      importedFrom,
      importRef: item.ref,
      confirmedAt: date,
      publishedAt: item.status === "published" ? date : null,
      reply: item.reply,
      repliedAt: item.reply ? (item.replyDate ?? date) : null,
      notifiedAt: now,
      createdAt: date,
    })
    .onConflictDoNothing()
    .returning({ id: reviews.id });
  if (!review) return "exists";
  if (images.length > 0)
    await tx
      .insert(reviewMedia)
      .values(
        images.map((image, position) => ({ tenantId, reviewId: review.id, ...image, position })),
      );
  return "created";
}

export interface ReviewExportRow {
  id: string;
  title: string;
  body: string;
  rating: number;
  status: string;
  flag: string | null;
  name: string;
  email: string;
  verified: boolean;
  createdAt: Date;
  publishedAt: Date | null;
  reply: string | null;
  repliedAt: Date | null;
  source: string;
  importedFrom: string | null;
  productSlug: string;
  productTitle: string;
  sku: string | null;
  media: ReviewImage[];
}

/** Alle bestätigten Bewertungen für den Export, älteste zuerst */
export async function exportReviews(tx: Tx): Promise<ReviewExportRow[]> {
  const rows = await tx
    .select({
      id: reviews.id,
      title: reviews.title,
      body: reviews.body,
      rating: reviews.rating,
      status: reviews.status,
      flag: reviews.flag,
      name: reviews.name,
      email: reviews.email,
      verified: reviews.verified,
      createdAt: reviews.createdAt,
      publishedAt: reviews.publishedAt,
      reply: reviews.reply,
      repliedAt: reviews.repliedAt,
      source: reviews.source,
      importedFrom: reviews.importedFrom,
      productSlug: products.slug,
      productTitle: products.title,
      sku: sql<
        string | null
      >`(select v.sku from ${variants} v where v.product_id = ${products.id} order by v.position, v.sku limit 1)`,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(sql`${reviews.status} <> 'unconfirmed'`)
    .orderBy(asc(reviews.createdAt));
  const media = new Map<string, ReviewImage[]>();
  if (rows.length > 0) {
    const all = await tx.select().from(reviewMedia).orderBy(asc(reviewMedia.position));
    for (const m of all) {
      const list = media.get(m.reviewId) ?? [];
      list.push({ basePath: m.basePath, widths: m.widths, width: m.width, height: m.height });
      media.set(m.reviewId, list);
    }
  }
  return rows.map((r) => ({ ...r, media: media.get(r.id) ?? [] }));
}
