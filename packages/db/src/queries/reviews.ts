import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  nextDigestAt,
  normalizeReviewTag,
  REVIEW_CONFIRM_DAYS,
  REVIEW_NOTICE_STARS,
  REVIEW_REPLY_MAX,
  REVIEW_TAG_MAX,
  REVIEW_TAGS_PER_REVIEW,
  reviewDisplayName,
  reviewFlag,
  type ReviewAnswerInput,
  type ReviewSort,
} from "../review-rules.js";
import { enqueueReviewEvents } from "./review-api.js";
import { answersFor, saveReviewAnswers, type ShownAnswer } from "./review-questions.js";
import {
  companyProfiles,
  jobs,
  memberships,
  orderItems,
  orders,
  products,
  reviewAnswers,
  reviewMedia,
  reviewReports,
  reviewRequests,
  reviewSettings,
  reviews,
  reviewVotes,
  shops,
  user,
  variants,
} from "../schema/index.js";

/* Bewertungen (Phase R). Alle Funktionen erwarten withTenant. */

export type ReviewSettings = Omit<typeof reviewSettings.$inferSelect, "tenantId" | "updatedAt">;

export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  enabled: false,
  whoCanReview: "buyers",
  publish: "instant",
  requestsEnabled: false,
  requestDelayDays: 7,
  reminderDays: 7,
  thanksCodeId: null,
  thanksScope: "photo",
  notifyMerchant: true,
};

export async function getReviewSettings(tx: Tx): Promise<ReviewSettings> {
  const [row] = await tx.select().from(reviewSettings);
  if (!row) return DEFAULT_REVIEW_SETTINGS;
  return {
    enabled: row.enabled,
    whoCanReview: row.whoCanReview,
    publish: row.publish,
    requestsEnabled: row.requestsEnabled,
    requestDelayDays: row.requestDelayDays,
    reminderDays: row.reminderDays,
    thanksCodeId: row.thanksCodeId,
    thanksScope: row.thanksScope,
    notifyMerchant: row.notifyMerchant,
  };
}

/** Teilweise speichern – fehlende Felder bleiben, wie sie sind */
export async function saveReviewSettings(
  tx: Tx,
  tenantId: string,
  settings: Partial<ReviewSettings>,
): Promise<void> {
  const current = await getReviewSettings(tx);
  const next = { ...current, ...settings };
  await tx
    .insert(reviewSettings)
    .values({ tenantId, ...next })
    .onConflictDoUpdate({ target: reviewSettings.tenantId, set: next });
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Bedingung „gehört zu diesem Artikel“ bzw. bei null „ist eine Shopbewertung“ (R4) */
export const reviewTarget = (productId: string | null): SQL =>
  productId ? eq(reviews.productId, productId) : isNull(reviews.productId);

export interface ReviewImage {
  basePath: string;
  widths: number[];
  width: number;
  height: number;
}

export interface NewReview {
  /** null = Shopbewertung (R4) */
  productId: string | null;
  variantLabel: string;
  email: string;
  name: string;
  rating: number;
  title: string;
  body: string;
  /** Antworten auf eigene Fragen (R3), schon geprüft */
  answers?: ReviewAnswerInput[];
}

/**
 * Bewertung aus dem Formular anlegen – unbestätigt, nirgends sichtbar – und die Mail mit dem
 * Bestätigungslink einreihen. Ob die Adresse den Artikel gekauft hat, verrät erst die Bestätigung
 * (sonst ließe sich fremder Einkauf abfragen).
 */
export async function submitReview(
  tx: Tx,
  tenantId: string,
  input: NewReview,
  images: ReviewImage[] = [],
  now = new Date(),
): Promise<{ id: string }> {
  // Alte, nie bestätigte Bewertungen räumen
  await tx
    .delete(reviews)
    .where(
      and(
        eq(reviews.status, "unconfirmed"),
        lt(reviews.createdAt, new Date(now.getTime() - REVIEW_CONFIRM_DAYS * 86_400_000)),
      ),
    );
  const token = randomBytes(24).toString("base64url");
  const { answers, ...fields } = input;
  const [review] = await tx
    .insert(reviews)
    .values({
      tenantId,
      ...fields,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      title: input.title.trim(),
      body: input.body.trim(),
      confirmTokenHash: hashToken(token),
      createdAt: now,
    })
    .returning({ id: reviews.id });
  await saveReviewAnswers(tx, tenantId, review!.id, answers ?? []);
  if (images.length > 0) {
    await tx
      .insert(reviewMedia)
      .values(
        images.map((image, position) => ({ tenantId, reviewId: review!.id, ...image, position })),
      );
  }
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: "review_confirm", reviewId: review!.id, token },
  });
  return review!;
}

/**
 * Hat diese Adresse den Artikel bezahlt gekauft? Testbestellungen zählen nur, solange der Shop noch
 * nicht eröffnet ist (Vorschau, Demo) – im eröffneten Shop nicht.
 */
export async function boughtProduct(tx: Tx, email: string, productId: string): Promise<boolean> {
  const [shop] = await tx.select({ status: shops.status }).from(shops).limit(1);
  const [row] = await tx
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .innerJoin(variants, eq(variants.id, orderItems.variantId))
    .where(
      and(
        eq(orders.email, email.toLowerCase()),
        inArray(orders.status, ["paid", "shipped"]),
        shop?.status === "live" ? eq(orders.test, false) : undefined,
        eq(variants.productId, productId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Hat diese Adresse im Shop bezahlt eingekauft? Für Shopbewertungen (R4); Testbestellungen wie bei
 * boughtProduct.
 */
export async function boughtFromShop(tx: Tx, email: string): Promise<boolean> {
  const [shop] = await tx.select({ status: shops.status }).from(shops).limit(1);
  const [row] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.email, email.toLowerCase()),
        inArray(orders.status, ["paid", "shipped"]),
        shop?.status === "live" ? eq(orders.test, false) : undefined,
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Unbestätigte Bewertung zum Link (für die Bestätigungsseite); null, wenn ungültig oder abgelaufen */
export async function reviewForToken(tx: Tx, token: string, now = new Date()) {
  const [row] = await tx
    .select({
      id: reviews.id,
      rating: reviews.rating,
      title: reviews.title,
      productTitle: products.title,
      productSlug: products.slug,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(
      and(
        eq(reviews.confirmTokenHash, hashToken(token)),
        eq(reviews.status, "unconfirmed"),
        gt(reviews.createdAt, new Date(now.getTime() - REVIEW_CONFIRM_DAYS * 86_400_000)),
      ),
    );
  return row ?? null;
}

/** `productSlug` null = Shopbewertung (R4) */
export type ConfirmOutcome =
  | { outcome: "published" | "pending"; productSlug: string | null; removed: ReviewImage[] }
  | { outcome: "not_buyer"; productSlug: string | null; removed: ReviewImage[] }
  | { outcome: "invalid" };

/**
 * Bestätigen: verifiziert, wenn die Adresse den Artikel gekauft hat; „nur Käufer“ ohne Kauf löscht
 * die Bewertung. Eine frühere Bewertung derselben Adresse zum Artikel wird ersetzt. Auffällige
 * Texte und „erst prüfen“ landen in der Prüfung, sonst sofort im Shop. `removed` = Fotos, deren
 * Dateien der Aufrufer löschen soll.
 */
export async function confirmReview(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<ConfirmOutcome> {
  const found = await reviewForToken(tx, token, now);
  if (!found) return { outcome: "invalid" };
  const [review] = await tx.select().from(reviews).where(eq(reviews.id, found.id)).for("update");
  if (!review || review.status !== "unconfirmed") return { outcome: "invalid" };
  const settings = await getReviewSettings(tx);
  const verified = review.productId
    ? await boughtProduct(tx, review.email, review.productId)
    : await boughtFromShop(tx, review.email);

  if (settings.whoCanReview === "buyers" && !verified) {
    const removed = await reviewImagesWhere(tx, eq(reviews.id, review.id));
    await tx.delete(reviews).where(eq(reviews.id, review.id));
    return { outcome: "not_buyer", productSlug: found.productSlug, removed };
  }
  const result = await finalizeReview(tx, review, { verified, settings, now });
  return { ...result, productSlug: found.productSlug };
}

async function reviewImagesWhere(tx: Tx, where: SQL): Promise<ReviewImage[]> {
  return tx
    .select({
      basePath: reviewMedia.basePath,
      widths: reviewMedia.widths,
      width: reviewMedia.width,
      height: reviewMedia.height,
    })
    .from(reviewMedia)
    .innerJoin(reviews, eq(reviews.id, reviewMedia.reviewId))
    .where(where);
}

/**
 * Bewertung gilt (bestätigt bzw. über eine Anfrage abgegeben): eine frühere derselben Adresse zum
 * Artikel wird ersetzt; auffällige Texte und „erst prüfen“ gehen in die Prüfung, sonst sofort in
 * den Shop. `removed` = Fotos, deren Dateien der Aufrufer löschen soll.
 */
export async function finalizeReview(
  tx: Tx,
  review: Pick<
    typeof reviews.$inferSelect,
    "id" | "tenantId" | "productId" | "email" | "rating" | "title" | "body"
  >,
  options: { verified: boolean; settings: ReviewSettings; now: Date; incentivized?: boolean },
): Promise<{ outcome: "published" | "pending"; removed: ReviewImage[] }> {
  const older = and(
    reviewTarget(review.productId),
    eq(reviews.email, review.email),
    ne(reviews.status, "unconfirmed"),
    ne(reviews.id, review.id),
  )!;
  const removed = await reviewImagesWhere(tx, older);
  await tx.delete(reviews).where(older);
  const flag = reviewFlag(`${review.title}\n${review.body}`);
  const publish = !flag && options.settings.publish === "instant";
  await tx
    .update(reviews)
    .set({
      status: publish ? "published" : "pending",
      verified: options.verified,
      flag,
      incentivized: options.incentivized ?? false,
      confirmTokenHash: null,
      confirmedAt: options.now,
      publishedAt: publish ? options.now : null,
    })
    .where(eq(reviews.id, review.id));
  await queueReviewNotice(tx, review, options.settings, options.now);
  // Webhooks (R5): eingegangen, und – wenn gleich sichtbar – veröffentlicht
  await enqueueReviewEvents(tx, review.tenantId, "review.created", [review.id]);
  if (publish) await enqueueReviewEvents(tx, review.tenantId, "review.published", [review.id]);
  return { outcome: publish ? "published" : "pending", removed };
}

/**
 * Hinweis an den Händler (R3): 1–3 Sterne sofort, sonst in der Tagesübersicht um 18 Uhr (ein Job
 * je Firma sammelt alles, was bis dahin kam). Ohne Hinweis gilt die Bewertung gleich als gemeldet.
 */
async function queueReviewNotice(
  tx: Tx,
  review: Pick<typeof reviews.$inferSelect, "id" | "tenantId" | "rating">,
  settings: ReviewSettings,
  now: Date,
): Promise<void> {
  if (!settings.notifyMerchant) {
    await tx.update(reviews).set({ notifiedAt: now }).where(eq(reviews.id, review.id));
    return;
  }
  if (review.rating <= REVIEW_NOTICE_STARS) {
    await tx.insert(jobs).values({
      tenantId: review.tenantId,
      type: "mail",
      status: "queued",
      payload: { template: "review_notice", reviewId: review.id },
    });
    return;
  }
  const [waiting] = await tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.type, "mail"),
        eq(jobs.status, "queued"),
        sql`${jobs.payload}->>'template' = 'review_digest'`,
      ),
    )
    .limit(1);
  if (waiting) return;
  await tx.insert(jobs).values({
    tenantId: review.tenantId,
    type: "mail",
    status: "queued",
    runAfter: nextDigestAt(now),
    payload: { template: "review_digest" },
  });
}

export interface ReviewSummary {
  count: number;
  /** Durchschnitt, null ohne Bewertungen */
  average: number | null;
  /** Anzahl je Sterne, Index 0 = 5 Sterne … Index 4 = 1 Stern */
  distribution: [number, number, number, number, number];
}

/** Zusammenfassung eines Artikels bzw. (null) der Shopbewertungen */
export async function productReviewSummary(
  tx: Tx,
  productId: string | null,
): Promise<ReviewSummary> {
  const rows = await tx
    .select({ rating: reviews.rating, n: sql<number>`count(*)::int` })
    .from(reviews)
    .where(and(reviewTarget(productId), eq(reviews.status, "published")))
    .groupBy(reviews.rating);
  return summaryFromCounts(rows);
}

/** Durchschnitt und Verteilung aus der Anzahl je Sterne */
export function summaryFromCounts(rows: { rating: number; n: number }[]): ReviewSummary {
  const distribution: ReviewSummary["distribution"] = [0, 0, 0, 0, 0];
  let sum = 0;
  let count = 0;
  for (const { rating, n } of rows) {
    distribution[5 - rating] = n;
    sum += rating * n;
    count += n;
  }
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, distribution };
}

export interface PublicReview {
  id: string;
  displayName: string;
  rating: number;
  title: string;
  body: string;
  variantLabel: string;
  verified: boolean;
  /** Mit Dankeschön-Rabattcode bewertet (R2) */
  incentivized: boolean;
  /** Beim Umzug übernommen (R3), z. B. „Judge.me“ */
  importedFrom: string | null;
  publishedAt: Date;
  helpfulUp: number;
  helpfulDown: number;
  /** Öffentliche Antwort des Händlers (R3) */
  reply: string | null;
  repliedAt: Date | null;
  /** Antworten auf eigene Fragen (R3) */
  answers: ShownAnswer[];
  media: (ReviewImage & { id: string })[];
}

const mediaCount = sql`(select count(*) from review_media m where m.review_id = ${reviews.id})`;

const SORTS: Record<ReviewSort, SQL[]> = {
  // Hilfreich, mit Fotos, ausführlich, neu – in dieser Reihenfolge
  relevant: [
    sql`(${reviews.helpfulUp} - ${reviews.helpfulDown}) desc`,
    sql`${mediaCount} > 0 desc`,
    sql`least(length(${reviews.body}), 400) desc`,
    desc(reviews.publishedAt),
  ],
  neueste: [desc(reviews.publishedAt)],
  beste: [desc(reviews.rating), desc(reviews.publishedAt)],
  schlechteste: [asc(reviews.rating), desc(reviews.publishedAt)],
  fotos: [sql`${mediaCount} > 0 desc`, desc(reviews.publishedAt)],
  hilfreich: [sql`${reviews.helpfulUp} desc`, desc(reviews.publishedAt)],
};

/** Veröffentlichte Bewertungen eines Artikels bzw. (null) des Shops für den Shop */
export async function listProductReviews(
  tx: Tx,
  productId: string | null,
  options: {
    stars?: number | null;
    sort?: ReviewSort;
    limit?: number;
    photosOnly?: boolean;
    /** Nur Bewertungen mit dieser Antwort auf eine Auswahl-Frage (R3) */
    answer?: { questionId: string; value: string } | null;
    offset?: number;
  } = {},
): Promise<PublicReview[]> {
  const conditions: SQL[] = [reviewTarget(productId), eq(reviews.status, "published")];
  if (options.stars) conditions.push(eq(reviews.rating, options.stars));
  if (options.answer)
    conditions.push(
      sql`exists (select 1 from ${reviewAnswers} a where a.review_id = ${reviews.id} and a.question_id = ${options.answer.questionId} and a.value = ${options.answer.value})`,
    );
  if (options.sort === "fotos") conditions.push(sql`${mediaCount} > 0`);
  // ID als letzter Schlüssel: gleiche Werte (Import) dürfen beim Nachladen nichts verschieben
  const rows = await tx
    .select()
    .from(reviews)
    .where(and(...conditions))
    .orderBy(...SORTS[options.sort ?? "relevant"], desc(reviews.id))
    .limit(options.limit ?? 10)
    .offset(options.offset ?? 0);
  return toPublicReviews(tx, rows);
}

/** Zeilen in die Form für den Shop bringen (mit Fotos und Antworten auf eigene Fragen) */
export async function toPublicReviews(
  tx: Tx,
  rows: (typeof reviews.$inferSelect)[],
): Promise<PublicReview[]> {
  const ids = rows.map((r) => r.id);
  const media = await mediaFor(tx, ids);
  const answers = await answersFor(tx, ids);
  return rows.map((r) => ({
    id: r.id,
    displayName: reviewDisplayName(r.name),
    rating: r.rating,
    title: r.title,
    body: r.body,
    variantLabel: r.variantLabel,
    verified: r.verified,
    incentivized: r.incentivized,
    importedFrom: r.importedFrom,
    publishedAt: r.publishedAt ?? r.createdAt,
    helpfulUp: r.helpfulUp,
    helpfulDown: r.helpfulDown,
    reply: r.reply,
    repliedAt: r.repliedAt,
    answers: answers.get(r.id) ?? [],
    media: media.get(r.id) ?? [],
  }));
}

async function mediaFor(tx: Tx, reviewIds: string[]) {
  const map = new Map<string, PublicReview["media"]>();
  if (reviewIds.length === 0) return map;
  const rows = await tx
    .select()
    .from(reviewMedia)
    .where(inArray(reviewMedia.reviewId, reviewIds))
    .orderBy(asc(reviewMedia.position));
  for (const m of rows) {
    const list = map.get(m.reviewId) ?? [];
    list.push({
      id: m.id,
      basePath: m.basePath,
      widths: m.widths,
      width: m.width,
      height: m.height,
    });
    map.set(m.reviewId, list);
  }
  return map;
}

/** Fotos aller veröffentlichten Bewertungen eines Artikels (Galerie), neueste zuerst */
export async function productReviewPhotos(tx: Tx, productId: string, limit = 12) {
  return tx
    .select({
      id: reviewMedia.id,
      reviewId: reviewMedia.reviewId,
      basePath: reviewMedia.basePath,
      widths: reviewMedia.widths,
      width: reviewMedia.width,
      height: reviewMedia.height,
    })
    .from(reviewMedia)
    .innerJoin(reviews, eq(reviews.id, reviewMedia.reviewId))
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "published")))
    .orderBy(desc(reviews.publishedAt), asc(reviewMedia.position))
    .limit(limit);
}

/**
 * „Hilfreich?“ – eine Stimme je Besucher und Bewertung; eine neue Stimme ersetzt die alte. Die
 * Zähler werden aus den Stimmen neu gezählt.
 */
export async function voteReview(
  tx: Tx,
  tenantId: string,
  reviewId: string,
  voter: string,
  value: 1 | -1,
): Promise<void> {
  const [review] = await tx
    .select({ id: reviews.id })
    .from(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.status, "published")));
  if (!review) return;
  const voterHash = createHash("sha256").update(voter).digest("hex");
  await tx
    .insert(reviewVotes)
    .values({ tenantId, reviewId, voter: voterHash, value })
    .onConflictDoUpdate({ target: [reviewVotes.reviewId, reviewVotes.voter], set: { value } });
  await tx
    .update(reviews)
    .set({
      helpfulUp: sql`(select count(*) from review_votes v where v.review_id = ${reviewId} and v.value = 1)`,
      helpfulDown: sql`(select count(*) from review_votes v where v.review_id = ${reviewId} and v.value = -1)`,
    })
    .where(eq(reviews.id, reviewId));
}

/* ---------- Admin ---------- */

export type AdminReviewStatus = "pending" | "published" | "hidden";

export interface AdminReview {
  id: string;
  /** null = Shopbewertung (R4) */
  productId: string | null;
  productTitle: string | null;
  productSlug: string | null;
  name: string;
  email: string;
  rating: number;
  title: string;
  body: string;
  variantLabel: string;
  status: AdminReviewStatus;
  verified: boolean;
  flag: string | null;
  source: string;
  importedFrom: string | null;
  reply: string | null;
  repliedAt: Date | null;
  tags: string[];
  answers: ShownAnswer[];
  createdAt: Date;
  media: PublicReview["media"];
}

export interface AdminReviewFilter {
  status?: AdminReviewStatus;
  stars?: number;
  verified?: boolean;
  photos?: boolean;
  /** true = noch ohne Antwort */
  unanswered?: boolean;
  /** true = mit offener Meldung (R3, Melden) */
  reported?: boolean;
  productId?: string;
  /** Nur Artikel- bzw. nur Shopbewertungen (R4) */
  kind?: "product" | "shop";
  tag?: string;
  /** Suche in Titel, Text, Name und E-Mail */
  query?: string;
  limit?: number;
}

/** Bestätigte Bewertungen für den Admin, neueste zuerst; unbestätigte zeigt niemand */
export async function listReviews(tx: Tx, filter: AdminReviewFilter = {}): Promise<AdminReview[]> {
  const conditions: SQL[] = [
    filter.status ? eq(reviews.status, filter.status) : ne(reviews.status, "unconfirmed"),
  ];
  if (filter.stars) conditions.push(eq(reviews.rating, filter.stars));
  if (filter.verified) conditions.push(eq(reviews.verified, true));
  if (filter.photos) conditions.push(sql`${mediaCount} > 0`);
  if (filter.unanswered) conditions.push(sql`${reviews.reply} is null`);
  if (filter.reported)
    conditions.push(
      sql`exists (select 1 from ${reviewReports} r where r.review_id = ${reviews.id} and r.status = 'open')`,
    );
  if (filter.productId) conditions.push(eq(reviews.productId, filter.productId));
  if (filter.kind === "shop") conditions.push(isNull(reviews.productId));
  if (filter.kind === "product") conditions.push(sql`${reviews.productId} is not null`);
  if (filter.tag) conditions.push(sql`${reviews.tags} @> array[${filter.tag}]::text[]`);
  if (filter.query) {
    const like = `%${filter.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      sql`(${reviews.title} ilike ${like} or ${reviews.body} ilike ${like} or ${reviews.name} ilike ${like} or ${reviews.email} ilike ${like})`,
    );
  }
  const rows = await tx
    .select({
      review: reviews,
      productTitle: products.title,
      productSlug: products.slug,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(and(...conditions))
    .orderBy(desc(reviews.createdAt))
    .limit(filter.limit ?? 200);
  const ids = rows.map((r) => r.review.id);
  const media = await mediaFor(tx, ids);
  const answers = await answersFor(tx, ids);
  return rows.map(({ review: r, productTitle, productSlug }) => ({
    id: r.id,
    productId: r.productId,
    productTitle,
    productSlug,
    name: r.name,
    email: r.email,
    rating: r.rating,
    title: r.title,
    body: r.body,
    variantLabel: r.variantLabel,
    status: r.status as AdminReviewStatus,
    verified: r.verified,
    flag: r.flag,
    source: r.source,
    importedFrom: r.importedFrom,
    reply: r.reply,
    repliedAt: r.repliedAt,
    tags: r.tags,
    answers: answers.get(r.id) ?? [],
    createdAt: r.createdAt,
    media: media.get(r.id) ?? [],
  }));
}

/** Alle vergebenen Schlagworte (für den Filter) */
export async function reviewTags(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ tag: string }>(
    sql`select distinct unnest(${reviews.tags}) as tag from ${reviews} order by 1 limit 200`,
  );
  return rows.map((r) => r.tag);
}

/** Artikel, zu denen es Bewertungen gibt (für den Filter) */
export async function reviewedProducts(tx: Tx): Promise<{ id: string; title: string }[]> {
  return tx
    .selectDistinct({ id: products.id, title: products.title })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(ne(reviews.status, "unconfirmed"))
    .orderBy(asc(products.title))
    .limit(500);
}

export async function reviewStatusCounts(tx: Tx): Promise<Record<AdminReviewStatus, number>> {
  const rows = await tx
    .select({ status: reviews.status, n: sql<number>`count(*)::int` })
    .from(reviews)
    .where(ne(reviews.status, "unconfirmed"))
    .groupBy(reviews.status);
  const counts = { pending: 0, published: 0, hidden: 0 };
  for (const { status, n } of rows) if (status !== "unconfirmed") counts[status] = n;
  return counts;
}

export class ReviewError extends Error {}

/**
 * Freigeben oder verbergen. Verbergen braucht einen sachlichen Grund (UWG: nicht wegen der
 * Sterne) – er steht in `flag`.
 */
export async function moderateReview(
  tx: Tx,
  id: string,
  action: { status: "published" } | { status: "hidden"; reason: string },
  now = new Date(),
): Promise<void> {
  const [review] = await tx.select().from(reviews).where(eq(reviews.id, id));
  if (!review || review.status === "unconfirmed")
    throw new ReviewError("Bewertung nicht gefunden.");
  if (action.status === "published") {
    await tx
      .update(reviews)
      .set({ status: "published", flag: null, publishedAt: review.publishedAt ?? now })
      .where(eq(reviews.id, id));
    if (review.status !== "published")
      await enqueueReviewEvents(tx, review.tenantId, "review.published", [id]);
  } else {
    if (!action.reason.trim()) throw new ReviewError("Bitte einen Grund angeben.");
    await tx
      .update(reviews)
      .set({ status: "hidden", flag: action.reason.trim() })
      .where(eq(reviews.id, id));
  }
}

/** Was die Bestätigungsmail braucht; null, wenn die Bewertung nicht mehr wartet */
export async function reviewMailContext(tx: Tx, reviewId: string) {
  const [row] = await tx
    .select({
      email: reviews.email,
      name: reviews.name,
      status: reviews.status,
      productTitle: products.title,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.id, reviewId));
  return row && row.status === "unconfirmed" ? row : null;
}

export type BulkReviewAction =
  | { kind: "publish" }
  | { kind: "hide"; reason: string }
  | { kind: "addTag"; tag: string }
  | { kind: "removeTag"; tag: string }
  | { kind: "delete" };

/**
 * Massenaktion über bestätigte Bewertungen. Gibt die Zahl der betroffenen Bewertungen zurück und
 * beim Löschen die Fotos, deren Dateien der Aufrufer entfernen soll.
 */
export async function bulkReviewAction(
  tx: Tx,
  ids: string[],
  action: BulkReviewAction,
  now = new Date(),
): Promise<{ count: number; removed: ReviewImage[] }> {
  if (ids.length === 0) return { count: 0, removed: [] };
  const where = and(inArray(reviews.id, ids), ne(reviews.status, "unconfirmed"))!;
  let rows: { id: string }[];
  switch (action.kind) {
    case "publish": {
      // Nur wer vorher nicht sichtbar war, meldet sich als veröffentlicht (R5)
      const before = await tx
        .select({ id: reviews.id, tenantId: reviews.tenantId })
        .from(reviews)
        .where(and(where, ne(reviews.status, "published")));
      rows = await tx
        .update(reviews)
        .set({
          status: "published",
          flag: null,
          publishedAt: sql`coalesce(${reviews.publishedAt}, ${now.toISOString()}::timestamptz)`,
        })
        .where(where)
        .returning({ id: reviews.id });
      if (before[0])
        await enqueueReviewEvents(
          tx,
          before[0].tenantId,
          "review.published",
          before.map((r) => r.id),
        );
      return { count: rows.length, removed: [] };
    }
    case "hide": {
      const reason = action.reason.trim();
      if (!reason) throw new ReviewError("Bitte einen Grund angeben.");
      rows = await tx
        .update(reviews)
        .set({ status: "hidden", flag: reason })
        .where(where)
        .returning({ id: reviews.id });
      return { count: rows.length, removed: [] };
    }
    case "addTag": {
      const tag = normalizeReviewTag(action.tag);
      if (!tag) throw new ReviewError(`Schlagwort: 1 bis ${REVIEW_TAG_MAX} Zeichen.`);
      rows = await tx
        .update(reviews)
        .set({ tags: sql`array_append(${reviews.tags}, ${tag})` })
        .where(
          and(
            where,
            sql`not (${reviews.tags} @> array[${tag}]::text[])`,
            sql`cardinality(${reviews.tags}) < ${REVIEW_TAGS_PER_REVIEW}`,
          ),
        )
        .returning({ id: reviews.id });
      return { count: rows.length, removed: [] };
    }
    case "removeTag":
      rows = await tx
        .update(reviews)
        .set({ tags: sql`array_remove(${reviews.tags}, ${action.tag})` })
        .where(and(where, sql`${reviews.tags} @> array[${action.tag}]::text[]`))
        .returning({ id: reviews.id });
      return { count: rows.length, removed: [] };
    case "delete": {
      const removed = await reviewImagesWhere(tx, where);
      rows = await tx.delete(reviews).where(where).returning({ id: reviews.id });
      return { count: rows.length, removed };
    }
  }
}

/**
 * Öffentliche Antwort setzen, ändern oder (leer) entfernen. Mit `notify` bekommt die Person eine
 * Mail – nicht bei anonymisierten Bewertungen.
 */
export async function replyToReview(
  tx: Tx,
  id: string,
  reply: string,
  options: { notify: boolean; now?: Date },
): Promise<"saved" | "removed"> {
  const [review] = await tx.select().from(reviews).where(eq(reviews.id, id)).for("update");
  if (!review || review.status === "unconfirmed")
    throw new ReviewError("Bewertung nicht gefunden.");
  const text = reply.trim();
  if (text.length > REVIEW_REPLY_MAX)
    throw new ReviewError(`Die Antwort darf höchstens ${REVIEW_REPLY_MAX} Zeichen haben.`);
  if (!text) {
    await tx.update(reviews).set({ reply: null, repliedAt: null }).where(eq(reviews.id, id));
    return "removed";
  }
  await tx
    .update(reviews)
    .set({ reply: text, repliedAt: options.now ?? new Date() })
    .where(eq(reviews.id, id));
  if (options.notify && !isAnonymized(review.email))
    await tx.insert(jobs).values({
      tenantId: review.tenantId,
      type: "mail",
      status: "queued",
      payload: { template: "review_reply", reviewId: id },
    });
  return "saved";
}

/** Was die Antwort-Mail braucht; null ohne Antwort */
export async function reviewReplyContext(tx: Tx, reviewId: string) {
  const [row] = await tx
    .select({
      email: reviews.email,
      name: reviews.name,
      rating: reviews.rating,
      title: reviews.title,
      reply: reviews.reply,
      status: reviews.status,
      productTitle: products.title,
      productSlug: products.slug,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.id, reviewId));
  return row?.reply && !isAnonymized(row.email) ? { ...row, reply: row.reply } : null;
}

/** Empfänger des Hinweises: E-Mail aus dem Firmenprofil, sonst der Inhaber (wie bei Bestellungen) */
export async function reviewNoticeRecipient(tx: Tx): Promise<string | null> {
  const [company] = await tx.select({ email: companyProfiles.email }).from(companyProfiles);
  if (company?.email) return company.email;
  const [owner] = await tx
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.role, "owner"))
    .limit(1);
  return owner?.email ?? null;
}

export interface ReviewNotice {
  id: string;
  rating: number;
  title: string;
  body: string;
  name: string;
  status: string;
  /** null = Shopbewertung (R4) */
  productTitle: string | null;
}

/**
 * Bewertungen für den Hinweis an den Händler holen und als gemeldet markieren: eine bestimmte
 * (sofort) oder alle noch nicht gemeldeten (Tagesübersicht).
 */
export async function takeReviewNotices(
  tx: Tx,
  reviewId: string | null,
  now = new Date(),
): Promise<ReviewNotice[]> {
  const rows = await tx
    .select({
      id: reviews.id,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      name: reviews.name,
      status: reviews.status,
      productTitle: products.title,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(
      and(
        reviewId ? eq(reviews.id, reviewId) : undefined,
        sql`${reviews.notifiedAt} is null`,
        ne(reviews.status, "unconfirmed"),
      ),
    )
    .orderBy(asc(reviews.rating), desc(reviews.createdAt))
    .limit(100)
    .for("update", { of: reviews });
  if (rows.length > 0)
    await tx
      .update(reviews)
      .set({ notifiedAt: now })
      .where(
        inArray(
          reviews.id,
          rows.map((r) => r.id),
        ),
      );
  return rows;
}

/** Bewertungen nach „Kunde löschen“ (DSGVO): E-Mail entfernt, Name ersetzt, Text und Fotos bleiben */
const ANONYMIZED_DOMAIN = "@anonymisiert.invalid";
export const ANONYMIZED_NAME = "Ehemaliger Kunde";

const isAnonymized = (email: string) => email.endsWith(ANONYMIZED_DOMAIN);

/**
 * Beim Löschen eines Kunden: bestätigte Bewertungen anonymisieren, unbestätigte löschen, offene
 * Bitten um Bewertung stoppen. `removed` = Fotos, deren Dateien der Aufrufer löschen soll.
 */
export async function anonymizeReviews(
  tx: Tx,
  email: string,
): Promise<{ count: number; removed: ReviewImage[] }> {
  const sameEmail = sql`lower(${reviews.email}) = ${email.toLowerCase()}`;
  const unconfirmed = and(sameEmail, eq(reviews.status, "unconfirmed"))!;
  const removed = await reviewImagesWhere(tx, unconfirmed);
  await tx.delete(reviews).where(unconfirmed);
  const rows = await tx
    .update(reviews)
    .set({
      name: ANONYMIZED_NAME,
      // eindeutig je Bewertung, damit „eine je Adresse und Artikel“ nicht greift
      email: sql`${reviews.id}::text || ${ANONYMIZED_DOMAIN}`,
    })
    .where(sameEmail)
    .returning({ id: reviews.id });
  const sameRequest = sql`lower(${reviewRequests.email}) = ${email.toLowerCase()}`;
  await tx
    .update(reviewRequests)
    .set({ status: "skipped", skipReason: "Kunde gelöscht" })
    .where(and(sameRequest, inArray(reviewRequests.status, ["scheduled", "sent", "reminded"])));
  await tx.update(reviewRequests).set({ email: "" }).where(sameRequest);
  return { count: rows.length, removed };
}
