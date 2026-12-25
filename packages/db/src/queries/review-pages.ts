import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { products, reviews } from "../schema/index.js";
import { publicProduct } from "./review-api.js";
import {
  productReviewSummary,
  summaryFromCounts,
  toPublicReviews,
  type PublicReview,
  type ReviewSummary,
} from "./reviews.js";

/*
 * Seite „Alle Bewertungen“ im Shop (Sprint R4): alle Artikelbewertungen mit Filter nach Sternen
 * und Artikel, dazu die Shopbewertungen. Nur sichtbare Artikel (nicht nur für Mitglieder).
 * Alle Funktionen erwarten withTenant.
 */

export type ReviewPageKind = "product" | "shop";

/** Durchschnitt und Verteilung aller Artikel- bzw. aller Shopbewertungen */
export async function reviewPageSummary(tx: Tx, kind: ReviewPageKind): Promise<ReviewSummary> {
  if (kind === "shop") return productReviewSummary(tx, null);
  const rows = await tx
    .select({ rating: reviews.rating, n: sql<number>`count(*)::int` })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.status, "published"), publicProduct()))
    .groupBy(reviews.rating);
  return summaryFromCounts(rows);
}

export type PageReview = PublicReview & { product: { title: string; slug: string } | null };

/** Veröffentlichte Bewertungen für die Seite, neueste zuerst */
export async function listPageReviews(
  tx: Tx,
  options: {
    kind: ReviewPageKind;
    stars?: number | null;
    productId?: string | null;
    limit?: number;
    offset?: number;
  },
): Promise<PageReview[]> {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;
  const conditions: SQL[] = [eq(reviews.status, "published")];
  if (options.stars) conditions.push(eq(reviews.rating, options.stars));
  if (options.kind === "shop") {
    conditions.push(sql`${reviews.productId} is null`);
    const rows = await tx
      .select()
      .from(reviews)
      .where(and(...conditions))
      .orderBy(desc(reviews.publishedAt), desc(reviews.id))
      .limit(limit)
      .offset(offset);
    return (await toPublicReviews(tx, rows)).map((r) => ({ ...r, product: null }));
  }
  conditions.push(publicProduct());
  if (options.productId) conditions.push(eq(reviews.productId, options.productId));
  const rows = await tx
    .select({ review: reviews, title: products.title, slug: products.slug })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(...conditions))
    .orderBy(desc(reviews.publishedAt), desc(reviews.id))
    .limit(limit)
    .offset(offset);
  const shown = await toPublicReviews(
    tx,
    rows.map((r) => r.review),
  );
  return shown.map((r, i) => ({ ...r, product: { title: rows[i]!.title, slug: rows[i]!.slug } }));
}

/** Anzahl für „Seite x von y“ mit denselben Filtern */
export async function countPageReviews(
  tx: Tx,
  options: { kind: ReviewPageKind; stars?: number | null; productId?: string | null },
): Promise<number> {
  const conditions: SQL[] = [eq(reviews.status, "published")];
  if (options.stars) conditions.push(eq(reviews.rating, options.stars));
  if (options.kind === "shop") {
    conditions.push(sql`${reviews.productId} is null`);
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(and(...conditions));
    return row?.n ?? 0;
  }
  conditions.push(publicProduct());
  if (options.productId) conditions.push(eq(reviews.productId, options.productId));
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(...conditions));
  return row?.n ?? 0;
}

/** Sichtbare Artikel mit veröffentlichten Bewertungen (Filter „Artikel“) */
export async function reviewPageProducts(
  tx: Tx,
): Promise<{ id: string; title: string; count: number }[]> {
  return tx
    .select({
      id: products.id,
      title: products.title,
      count: sql<number>`count(*)::int`,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.status, "published"), publicProduct()))
    .groupBy(products.id, products.title)
    .orderBy(asc(products.title))
    .limit(500);
}
