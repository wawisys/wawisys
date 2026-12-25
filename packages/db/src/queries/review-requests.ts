import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  discountCodes,
  jobs,
  orderItems,
  orders,
  products,
  reviewMedia,
  reviewOptouts,
  reviewRequests,
  reviews,
  shops,
  variants,
} from "../schema/index.js";
import { saveReviewAnswers } from "./review-questions.js";
import { finalizeReview, getReviewSettings, type NewReview, type ReviewImage } from "./reviews.js";

/*
 * Bewertungsanfragen per Mail (Phase R2). Nur Bestellungen mit Häkchen in der Kasse; geplant beim
 * Versand, vor jeder Mail neu geprüft. Alle Funktionen erwarten withTenant.
 */

export const REVIEW_REQUEST_JOB = "mail";
/** So lange gilt der Link aus Anfrage bzw. Erinnerung */
export const REVIEW_LINK_DAYS = 60;
const DAY = 86_400_000;

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const emailHash = (email: string) => sha(email.trim().toLowerCase());

export async function isOptedOut(tx: Tx, email: string): Promise<boolean> {
  const [row] = await tx
    .select({ e: reviewOptouts.emailHash })
    .from(reviewOptouts)
    .where(eq(reviewOptouts.emailHash, emailHash(email)));
  return Boolean(row);
}

/**
 * Beim Versand (shipOrder; digitale Artikel: bei Zahlung) die Anfrage planen – wenn das Häkchen
 * gesetzt ist, Anfragen an sind und es keine Abo-Verlängerung ist. Die Mail geht als Job mit
 * Startzeit raus; ein zweiter Aufruf legt nichts doppelt an.
 */
export async function scheduleReviewRequest(
  tx: Tx,
  tenantId: string,
  order: Pick<
    typeof orders.$inferSelect,
    "id" | "email" | "reviewConsentAt" | "subscriptionContractId" | "test"
  >,
  now = new Date(),
): Promise<void> {
  if (!order.reviewConsentAt || order.subscriptionContractId) return;
  const settings = await getReviewSettings(tx);
  if (!settings.enabled || !settings.requestsEnabled) return;
  const [shop] = await tx.select({ status: shops.status }).from(shops).limit(1);
  if (order.test && shop?.status === "live") return;
  if (await isOptedOut(tx, order.email)) return;
  const dueAt = new Date(now.getTime() + settings.requestDelayDays * DAY);
  const [request] = await tx
    .insert(reviewRequests)
    .values({ tenantId, orderId: order.id, email: order.email, dueAt })
    .onConflictDoNothing()
    .returning({ id: reviewRequests.id });
  if (!request) return;
  await tx.insert(jobs).values({
    tenantId,
    type: REVIEW_REQUEST_JOB,
    status: "queued",
    runAfter: dueAt,
    payload: { template: "review_request", requestId: request.id, step: 1 },
  });
}

/** Artikel einer Bestellung zum Bewerten (je Artikel einmal) und ob diese Adresse sie schon bewertet hat */
async function orderProducts(tx: Tx, orderId: string, email: string) {
  const rows = await tx
    .selectDistinctOn([products.id], {
      productId: products.id,
      title: products.title,
      slug: products.slug,
      active: products.active,
      variantLabel: orderItems.label,
    })
    .from(orderItems)
    .innerJoin(variants, eq(variants.id, orderItems.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.gift, false)))
    .orderBy(asc(products.id));
  const reviewed = new Set(
    rows.length === 0
      ? []
      : (
          await tx
            .select({ productId: reviews.productId })
            .from(reviews)
            .where(
              and(
                eq(reviews.email, email),
                inArray(
                  reviews.productId,
                  rows.map((r) => r.productId),
                ),
                sql`${reviews.status} <> 'unconfirmed'`,
              ),
            )
        ).map((r) => r.productId),
  );
  return rows
    .filter((r) => r.active)
    .map((r) => ({ ...r, reviewed: reviewed.has(r.productId) }))
    .sort((a, b) => a.title.localeCompare(b.title, "de"));
}

export interface ReviewRequestMail {
  email: string;
  name: string;
  orderNumber: number;
  token: string;
  step: 1 | 2;
  products: { title: string }[];
}

/**
 * Vor der Mail: noch alles gültig? (Anfragen an, nicht storniert, nicht abgemeldet, nicht alles
 * bewertet, Schritt passt.) Dann einen neuen Link anlegen. null = nichts senden (Grund steht an
 * der Anfrage). Nach dem Versand `markReviewRequestSent` aufrufen.
 */
export async function prepareReviewRequestMail(
  tx: Tx,
  requestId: string,
  step: 1 | 2,
  now = new Date(),
): Promise<ReviewRequestMail | null> {
  const [row] = await tx
    .select({ request: reviewRequests, order: orders })
    .from(reviewRequests)
    .innerJoin(orders, eq(orders.id, reviewRequests.orderId))
    .where(eq(reviewRequests.id, requestId))
    .for("update", { of: reviewRequests });
  if (!row) return null;
  const { request, order } = row;
  const skip = async (reason: string) => {
    await tx
      .update(reviewRequests)
      .set({ status: "skipped", skipReason: reason })
      .where(eq(reviewRequests.id, requestId));
    return null;
  };
  if (step === 1 && request.status !== "scheduled") return null;
  if (step === 2 && request.status !== "sent") return null;
  const settings = await getReviewSettings(tx);
  if (!settings.enabled || !settings.requestsEnabled) return skip("Anfragen ausgeschaltet");
  if (order.status === "cancelled") return skip("Bestellung storniert");
  if (await isOptedOut(tx, request.email)) return skip("abgemeldet");
  const items = await orderProducts(tx, order.id, request.email);
  if (items.length === 0) return skip("keine Artikel zum Bewerten");
  if (items.every((i) => i.reviewed)) {
    await tx
      .update(reviewRequests)
      .set({ status: "done", completedAt: now })
      .where(eq(reviewRequests.id, requestId));
    return null;
  }
  if (step === 2 && settings.reminderDays === null) return null;
  const token = randomBytes(24).toString("base64url");
  await tx
    .update(reviewRequests)
    .set({ tokenHashes: sql`array_append(${reviewRequests.tokenHashes}, ${sha(token)})` })
    .where(eq(reviewRequests.id, requestId));
  return {
    email: request.email,
    name: order.billingAddress.name,
    orderNumber: order.number,
    token,
    step,
    products: items.filter((i) => !i.reviewed).map((i) => ({ title: i.title })),
  };
}

/** Mail ist raus: Stand festhalten, nach der ersten die Erinnerung planen */
export async function markReviewRequestSent(
  tx: Tx,
  tenantId: string,
  requestId: string,
  step: 1 | 2,
  now = new Date(),
): Promise<void> {
  await tx
    .update(reviewRequests)
    .set(step === 1 ? { status: "sent", sentAt: now } : { status: "reminded", remindedAt: now })
    .where(eq(reviewRequests.id, requestId));
  const settings = await getReviewSettings(tx);
  if (step === 1 && settings.reminderDays !== null) {
    await tx.insert(jobs).values({
      tenantId,
      type: REVIEW_REQUEST_JOB,
      status: "queued",
      runAfter: new Date(now.getTime() + settings.reminderDays * DAY),
      payload: { template: "review_request", requestId, step: 2 },
    });
  }
}

/** Anfrage zum Link aus der Mail; null, wenn ungültig, abgelaufen oder abgemeldet */
export async function reviewRequestForToken(tx: Tx, token: string, now = new Date()) {
  const [request] = await tx
    .select()
    .from(reviewRequests)
    .where(sql`${sha(token)} = any(${reviewRequests.tokenHashes})`);
  if (!request || request.status === "skipped" || !request.sentAt) return null;
  const last = request.remindedAt ?? request.sentAt;
  if (now.getTime() - last.getTime() > REVIEW_LINK_DAYS * DAY) return null;
  const [order] = await tx
    .select({ number: orders.number, status: orders.status, billing: orders.billingAddress })
    .from(orders)
    .where(eq(orders.id, request.orderId));
  if (!order || order.status === "cancelled") return null;
  const [shopReview] = await tx
    .select({ id: reviews.id })
    .from(reviews)
    .where(
      and(
        isNull(reviews.productId),
        eq(reviews.email, request.email),
        sql`${reviews.status} <> 'unconfirmed'`,
      ),
    )
    .limit(1);
  return {
    id: request.id,
    email: request.email,
    name: order.billing.name,
    orderNumber: order.number,
    products: await orderProducts(tx, request.orderId, request.email),
    /** Shopbewertung dieser Adresse schon abgegeben (R4) */
    shopReviewed: Boolean(shopReview),
  };
}

export class ReviewRequestError extends Error {}

/**
 * Bewertung über den Link aus der Anfrage: kein zweites Bestätigen (die Mail ging an die Adresse
 * der Bestellung), daher „Verifizierter Kauf“. Dankeschön-Code, wenn eingestellt – für jede
 * Sternezahl. Sind danach alle Artikel bewertet, ist die Anfrage erledigt (keine Erinnerung).
 * `productId` null = Shopbewertung (R4): freiwillig, ohne Fotos und ohne Dankeschön-Code, zählt
 * nicht zum Erledigt-Stand.
 */
export async function submitRequestedReview(
  tx: Tx,
  tenantId: string,
  token: string,
  input: Omit<NewReview, "email" | "name" | "variantLabel"> & { name: string },
  images: ReviewImage[] = [],
  now = new Date(),
): Promise<{
  outcome: "published" | "pending";
  removed: ReviewImage[];
  thanksCode: string | null;
}> {
  const request = await reviewRequestForToken(tx, token, now);
  if (!request) throw new ReviewRequestError("Dieser Link ist nicht mehr gültig.");
  const settings = await getReviewSettings(tx);
  if (!settings.enabled) throw new ReviewRequestError("Bewertungen sind in diesem Shop aus.");
  if (input.productId === null) {
    const [review] = await tx
      .insert(reviews)
      .values({
        tenantId,
        productId: null,
        email: request.email,
        name: input.name.trim(),
        rating: input.rating,
        title: input.title.trim(),
        body: input.body.trim(),
        source: "request",
        createdAt: now,
      })
      .returning();
    const result = await finalizeReview(tx, review!, { verified: true, settings, now });
    return { ...result, thanksCode: null };
  }
  const product = request.products.find((p) => p.productId === input.productId);
  if (!product) throw new ReviewRequestError("Dieser Artikel gehört nicht zur Bestellung.");

  const [code] = settings.thanksCodeId
    ? await tx
        .select({ code: discountCodes.code, active: discountCodes.active })
        .from(discountCodes)
        .where(eq(discountCodes.id, settings.thanksCodeId))
    : [];
  const thanks =
    code?.active && (settings.thanksScope === "all" || images.length > 0) ? code.code : null;

  const [review] = await tx
    .insert(reviews)
    .values({
      tenantId,
      productId: product.productId,
      variantLabel: product.variantLabel,
      email: request.email,
      name: input.name.trim(),
      rating: input.rating,
      title: input.title.trim(),
      body: input.body.trim(),
      source: "request",
      createdAt: now,
    })
    .returning();
  await saveReviewAnswers(tx, tenantId, review!.id, input.answers ?? []);
  if (images.length > 0) {
    await tx
      .insert(reviewMedia)
      .values(
        images.map((image, position) => ({ tenantId, reviewId: review!.id, ...image, position })),
      );
  }
  const result = await finalizeReview(tx, review!, {
    verified: true,
    settings,
    now,
    incentivized: thanks !== null,
  });
  if (request.products.every((p) => p.reviewed || p.productId === product.productId)) {
    await tx
      .update(reviewRequests)
      .set({ status: "done", completedAt: now })
      .where(eq(reviewRequests.id, request.id));
  }
  return { ...result, thanksCode: thanks };
}

/** Abmelden über den Link in der Anfrage: keine Anfragen mehr an diese Adresse */
export async function optOutReviewRequests(
  tx: Tx,
  tenantId: string,
  token: string,
): Promise<boolean> {
  const [request] = await tx
    .select()
    .from(reviewRequests)
    .where(sql`${sha(token)} = any(${reviewRequests.tokenHashes})`);
  if (!request) return false;
  await tx
    .insert(reviewOptouts)
    .values({ tenantId, emailHash: emailHash(request.email) })
    .onConflictDoNothing();
  await tx
    .update(reviewRequests)
    .set({ status: "skipped", skipReason: "abgemeldet" })
    .where(
      and(
        eq(reviewRequests.email, request.email),
        inArray(reviewRequests.status, ["scheduled", "sent"]),
      ),
    );
  return true;
}

export interface ReviewRequestStats {
  days: number;
  sent: number;
  reviewed: number;
  optouts: number;
}

/** Übersicht im Admin: gesendete Anfragen, davon mit Bewertung, Abmeldungen */
export async function reviewRequestStats(
  tx: Tx,
  days = 30,
  now = new Date(),
): Promise<ReviewRequestStats> {
  const since = new Date(now.getTime() - days * DAY);
  const [row] = await tx
    .select({
      sent: sql<number>`count(*)::int`,
      reviewed: sql<number>`count(*) filter (where exists (
        select 1 from reviews r join variants v on v.product_id = r.product_id
        join order_items i on i.variant_id = v.id
        where i.order_id = ${reviewRequests.orderId} and r.email = ${reviewRequests.email}
          and r.source = 'request'))::int`,
    })
    .from(reviewRequests)
    .where(gte(reviewRequests.sentAt, since));
  const [opt] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewOptouts)
    .where(gte(reviewOptouts.createdAt, since));
  return { days, sent: row?.sent ?? 0, reviewed: row?.reviewed ?? 0, optouts: opt?.n ?? 0 };
}
