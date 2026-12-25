import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Tx } from "../client.js";
import { reviewDisplayName } from "../review-rules.js";
import { categories, products, reviewMedia, reviews, variants } from "../schema/index.js";
import { answersFor } from "./review-questions.js";
import { enqueueEvent, type WebhookEvent } from "./webhooks.js";

/*
 * Bewertungen nach außen (Sprint R5): ein JSON für REST-API, Webhooks und Claude, dazu die
 * Abfragen für den Abschnitt „Bewertungen“, das schwebende Siegel und die Feeds (Google,
 * ChatGPT). Alle Funktionen erwarten withTenant.
 */

type ReviewRow = typeof reviews.$inferSelect;

/** Nach „Kunde löschen“ steht statt der Adresse eine Kennung mit dieser Endung */
const ANONYMIZED = "@anonymisiert.invalid";

/** Artikel, die jeder sehen darf: aktiv, nicht nur für Mitglieder (auch nicht über die Kategorie) */
export const publicProduct = () =>
  and(
    eq(products.active, true),
    eq(products.membersOnly, false),
    sql`not exists (select 1 from ${categories} c where c.id = ${products.categoryId} and c.members_only)`,
  )!;

/** Bild in der größten Breite bis 1600 px, Pfad am Host des Shops (/media liegt immer dort) */
export function reviewPhotoPath(image: { basePath: string; widths: number[] }): string {
  const sorted = [...image.widths].sort((a, b) => a - b);
  const width = sorted.filter((w) => w <= 1600).pop() ?? sorted[0];
  return `/media/${image.basePath}-${width}.webp`;
}

export type ReviewApiStatus = "pending" | "published" | "hidden";

/**
 * Bewertung als JSON – gleich in /api/v1/reviews, Webhooks und den Claude-Werkzeugen. Eine
 * Shopbewertung (R4) hat `type: "shop"` und `product: null`.
 */
export function reviewJson(
  r: ReviewRow,
  product: { title: string; slug: string } | null,
  media: { basePath: string; widths: number[]; width: number; height: number }[],
  answers: { label: string; value: string }[],
) {
  const anonymized = r.email.endsWith(ANONYMIZED);
  return {
    id: r.id,
    type: r.productId ? ("product" as const) : ("shop" as const),
    status: r.status as ReviewApiStatus,
    rating: r.rating,
    title: r.title,
    body: r.body,
    /** Vollständiger Name, wie angegeben; im Shop steht „Vorname N.“ */
    name: r.name,
    display_name: reviewDisplayName(r.name),
    email: anonymized ? null : r.email,
    product:
      r.productId && product ? { id: r.productId, title: product.title, slug: product.slug } : null,
    variant: r.variantLabel || null,
    verified_purchase: r.verified,
    incentivized: r.incentivized,
    /** shop = Formular im Shop, request = Bitte um Bewertung per Mail, import = Umzug */
    source: r.source,
    imported_from: r.importedFrom,
    reply: r.reply,
    replied_at: r.repliedAt?.toISOString() ?? null,
    helpful_up: r.helpfulUp,
    helpful_down: r.helpfulDown,
    tags: r.tags,
    answers: answers.map((a) => ({ question: a.label, value: a.value })),
    photos: media.map((m) => ({ path: reviewPhotoPath(m), width: m.width, height: m.height })),
    created_at: r.createdAt.toISOString(),
    published_at: r.publishedAt?.toISOString() ?? null,
  };
}

export type ReviewJson = ReturnType<typeof reviewJson>;

async function jsonFor(
  tx: Tx,
  rows: { review: ReviewRow; title: string | null; slug: string | null }[],
): Promise<ReviewJson[]> {
  const ids = rows.map((r) => r.review.id);
  const media = ids.length
    ? await tx
        .select()
        .from(reviewMedia)
        .where(inArray(reviewMedia.reviewId, ids))
        .orderBy(asc(reviewMedia.position))
    : [];
  const answers = await answersFor(tx, ids);
  return rows.map(({ review, title, slug }) =>
    reviewJson(
      review,
      title !== null && slug !== null ? { title, slug } : null,
      media.filter((m) => m.reviewId === review.id),
      answers.get(review.id) ?? [],
    ),
  );
}

export interface ReviewJsonFilter {
  status?: ReviewApiStatus;
  productId?: string;
  /** Nur Artikel- bzw. nur Shopbewertungen (R4) */
  kind?: "product" | "shop";
  stars?: number;
  /** Nur Bewertungen, die seit diesem Zeitpunkt eingegangen sind */
  since?: Date;
  /** true = noch ohne Antwort */
  unanswered?: boolean;
  limit?: number;
  offset?: number;
}

/** Bestätigte Bewertungen, neueste zuerst; unbestätigte gibt es nach außen nicht */
export async function listReviewsJson(
  tx: Tx,
  filter: ReviewJsonFilter = {},
): Promise<ReviewJson[]> {
  const conditions: SQL[] = [
    filter.status ? eq(reviews.status, filter.status) : ne(reviews.status, "unconfirmed"),
  ];
  if (filter.productId) conditions.push(eq(reviews.productId, filter.productId));
  if (filter.kind === "shop") conditions.push(isNull(reviews.productId));
  if (filter.kind === "product") conditions.push(isNotNull(reviews.productId));
  if (filter.stars) conditions.push(eq(reviews.rating, filter.stars));
  if (filter.since) conditions.push(gte(reviews.createdAt, filter.since));
  if (filter.unanswered) conditions.push(sql`${reviews.reply} is null`);
  const rows = await tx
    .select({ review: reviews, title: products.title, slug: products.slug })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(and(...conditions))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0);
  return jsonFor(tx, rows);
}

export async function getReviewJson(tx: Tx, id: string): Promise<ReviewJson | null> {
  const rows = await tx
    .select({ review: reviews, title: products.title, slug: products.slug })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.id, id), ne(reviews.status, "unconfirmed")));
  const [one] = await jsonFor(tx, rows);
  return one ?? null;
}

/**
 * Webhook zu Bewertungen (R5): review.created, sobald eine Bewertung bestätigt ist (ob gleich
 * sichtbar oder erst in der Prüfung), review.published, sobald sie im Shop steht. Umzüge (CSV)
 * melden nichts – sonst kämen hunderte Meldungen auf einmal.
 */
export async function enqueueReviewEvents(
  tx: Tx,
  tenantId: string,
  type: Extract<WebhookEvent, `review.${string}`>,
  ids: string[],
): Promise<void> {
  for (const id of ids) {
    await enqueueEvent(tx, tenantId, type, async () => {
      const review = await getReviewJson(tx, id);
      return review ? { review } : null;
    });
  }
}

/* ------------------------------- Shop: Abschnitt und Siegel ------------------------------- */

export interface ShopReviewSummary {
  count: number;
  /** Durchschnitt mit einer Nachkommastelle, null ohne Bewertungen */
  average: number | null;
}

/** Alle veröffentlichten Produktbewertungen des Shops (für das Siegel) */
export async function shopReviewSummary(tx: Tx): Promise<ShopReviewSummary> {
  const [row] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      average: sql<string | null>`round(avg(${reviews.rating}), 1)`,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.status, "published"), publicProduct()));
  return { count: row?.count ?? 0, average: row?.average == null ? null : Number(row.average) };
}

export interface FeaturedReview {
  id: string;
  rating: number;
  title: string;
  body: string;
  displayName: string;
  verified: boolean;
  incentivized: boolean;
  importedFrom: string | null;
  publishedAt: Date;
  product: { title: string; slug: string };
  photo: { basePath: string; widths: number[]; width: number; height: number } | null;
}

/**
 * Bewertungen für den Abschnitt „Bewertungen“: veröffentlicht, ab `minStars` Sternen, mit Text,
 * zu sichtbaren Artikeln; neueste zuerst. Mit `withPhoto` nur solche mit Foto.
 */
export async function featuredReviews(
  tx: Tx,
  options: { minStars: number; limit: number; withPhoto?: boolean; productIds?: string[] },
): Promise<FeaturedReview[]> {
  const firstPhoto = sql<string | null>`(select m.id from ${reviewMedia} m
    where m.review_id = ${reviews.id} order by m.position limit 1)`;
  const conditions: SQL[] = [
    eq(reviews.status, "published"),
    gte(reviews.rating, options.minStars),
    sql`length(trim(${reviews.body})) > 0`,
    publicProduct(),
  ];
  if (options.withPhoto) conditions.push(sql`${firstPhoto} is not null`);
  if (options.productIds?.length) conditions.push(inArray(reviews.productId, options.productIds));
  const rows = await tx
    .select({
      review: reviews,
      title: products.title,
      slug: products.slug,
      photoId: firstPhoto,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(...conditions))
    .orderBy(desc(reviews.publishedAt), desc(reviews.id))
    .limit(options.limit);
  const photoIds = rows.flatMap((r) => (r.photoId ? [r.photoId] : []));
  const photos = photoIds.length
    ? await tx.select().from(reviewMedia).where(inArray(reviewMedia.id, photoIds))
    : [];
  return rows.map(({ review: r, title, slug, photoId }) => {
    const photo = photos.find((p) => p.id === photoId);
    return {
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      displayName: reviewDisplayName(r.name),
      verified: r.verified,
      incentivized: r.incentivized,
      importedFrom: r.importedFrom,
      publishedAt: r.publishedAt ?? r.createdAt,
      product: { title, slug },
      photo: photo
        ? {
            basePath: photo.basePath,
            widths: photo.widths,
            width: photo.width,
            height: photo.height,
          }
        : null,
    };
  });
}

/* ------------------------------------------ Feeds ------------------------------------------ */

/** Anzahl und Durchschnitt je Artikel (ChatGPT-Feed: review_count, star_rating) */
export async function productReviewStats(
  tx: Tx,
): Promise<Map<string, { count: number; average: number }>> {
  const rows = await tx
    .select({
      productId: reviews.productId,
      count: sql<number>`count(*)::int`,
      average: sql<string>`avg(${reviews.rating})`,
    })
    .from(reviews)
    .where(and(eq(reviews.status, "published"), isNotNull(reviews.productId)))
    .groupBy(reviews.productId);
  return new Map(rows.map((r) => [r.productId!, { count: r.count, average: Number(r.average) }]));
}

export interface FeedReview {
  id: string;
  rating: number;
  title: string;
  body: string;
  name: string;
  anonymized: boolean;
  verified: boolean;
  incentivized: boolean;
  source: string;
  publishedAt: Date;
  photos: { basePath: string; widths: number[] }[];
  product: { id: string; title: string; slug: string; skus: string[]; eans: string[] };
}

/**
 * Alle veröffentlichten Bewertungen für den Google-Feed (Produktbewertungen). Google erwartet
 * immer den vollen Feed – was fehlt, löscht Google. Artikel nur für Mitglieder bleiben draußen.
 */
export async function listFeedReviews(tx: Tx, limit = 50_000): Promise<FeedReview[]> {
  const rows = await tx
    .select({ review: reviews, title: products.title, slug: products.slug })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.status, "published"), publicProduct()))
    .orderBy(asc(reviews.publishedAt), asc(reviews.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const productIds = [...new Set(rows.map((r) => r.review.productId!))];
  const variantRows = await tx
    .select({ productId: variants.productId, sku: variants.sku, ean: variants.ean })
    .from(variants)
    .where(inArray(variants.productId, productIds))
    .orderBy(asc(variants.position));
  const media = await tx
    .select({
      reviewId: reviewMedia.reviewId,
      basePath: reviewMedia.basePath,
      widths: reviewMedia.widths,
    })
    .from(reviewMedia)
    .innerJoin(reviews, eq(reviews.id, reviewMedia.reviewId))
    .where(eq(reviews.status, "published"))
    .orderBy(asc(reviewMedia.position));
  return rows.map(({ review: r, title, slug }) => {
    const own = variantRows.filter((v) => v.productId === r.productId);
    return {
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      name: reviewDisplayName(r.name),
      anonymized: r.email.endsWith(ANONYMIZED),
      verified: r.verified,
      incentivized: r.incentivized,
      source: r.source,
      publishedAt: r.publishedAt ?? r.createdAt,
      photos: media
        .filter((m) => m.reviewId === r.id)
        .map((m) => ({ basePath: m.basePath, widths: m.widths })),
      product: {
        id: r.productId!,
        title,
        slug,
        skus: own.map((v) => v.sku),
        eans: own.flatMap((v) => (v.ean ? [v.ean] : [])),
      },
    };
  });
}
