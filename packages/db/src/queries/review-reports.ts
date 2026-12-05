import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { REVIEW_REPORT_DETAILS_MAX, type ReviewReportReason } from "../review-rules.js";
import { jobs, products, reviewReports, reviews } from "../schema/index.js";
import { ReviewError } from "./reviews.js";

/* Melden von Bewertungen (Phase R3, DSA Art. 16). Alle Funktionen erwarten withTenant. */

export interface ReviewReportInput {
  reason: ReviewReportReason;
  details: string;
  name: string;
  /** Für die Rückmeldung zur Entscheidung; leer = keine */
  email: string | null;
}

/**
 * Meldung aufnehmen – nur für veröffentlichte Bewertungen. Dieselbe Adresse meldet eine Bewertung
 * nur einmal, solange die Meldung offen ist. Der Händler bekommt gleich einen Hinweis.
 */
export async function reportReview(
  tx: Tx,
  tenantId: string,
  reviewId: string,
  input: ReviewReportInput,
): Promise<"reported" | "duplicate"> {
  const [review] = await tx
    .select({ status: reviews.status })
    .from(reviews)
    .where(eq(reviews.id, reviewId));
  if (review?.status !== "published") throw new ReviewError("Diese Bewertung gibt es nicht mehr.");
  const email = input.email?.trim().toLowerCase() || null;
  if (email) {
    const [open] = await tx
      .select({ id: reviewReports.id })
      .from(reviewReports)
      .where(
        and(
          eq(reviewReports.reviewId, reviewId),
          eq(reviewReports.status, "open"),
          eq(reviewReports.email, email),
        ),
      );
    if (open) return "duplicate";
  }
  const [report] = await tx
    .insert(reviewReports)
    .values({
      tenantId,
      reviewId,
      reason: input.reason,
      details: input.details.trim().slice(0, REVIEW_REPORT_DETAILS_MAX),
      name: input.name.trim().slice(0, 80),
      email,
    })
    .returning({ id: reviewReports.id });
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: "review_report", reportId: report!.id },
  });
  return "reported";
}

export interface OpenReport {
  id: string;
  reason: string;
  details: string;
  name: string;
  hasEmail: boolean;
  createdAt: Date;
}

/** Offene Meldungen je Bewertung (für die Karten im Admin) */
export async function openReportsFor(
  tx: Tx,
  reviewIds: string[],
): Promise<Map<string, OpenReport[]>> {
  const map = new Map<string, OpenReport[]>();
  if (reviewIds.length === 0) return map;
  const rows = await tx
    .select()
    .from(reviewReports)
    .where(and(inArray(reviewReports.reviewId, reviewIds), eq(reviewReports.status, "open")))
    .orderBy(asc(reviewReports.createdAt));
  for (const r of rows) {
    const list = map.get(r.reviewId) ?? [];
    list.push({
      id: r.id,
      reason: r.reason,
      details: r.details,
      name: r.name,
      hasEmail: r.email !== null,
      createdAt: r.createdAt,
    });
    map.set(r.reviewId, list);
  }
  return map;
}

/** Bewertungen mit offener Meldung */
export async function reportedReviewCount(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(distinct ${reviewReports.reviewId})::int` })
    .from(reviewReports)
    .where(eq(reviewReports.status, "open"));
  return row?.n ?? 0;
}

export type ReportDecision = { action: "keep"; note: string } | { action: "hide"; reason: string };

/**
 * Über alle offenen Meldungen einer Bewertung entscheiden: bleibt (Begründung nötig) oder wird
 * verborgen (sachlicher Grund). Wer eine E-Mail angegeben hat, bekommt die Entscheidung per Mail.
 */
export async function decideReports(
  tx: Tx,
  reviewId: string,
  decision: ReportDecision,
  now = new Date(),
): Promise<number> {
  const text = (decision.action === "keep" ? decision.note : decision.reason).trim();
  if (!text)
    throw new ReviewError(
      decision.action === "keep"
        ? "Bitte die Entscheidung begründen."
        : "Bitte einen Grund wählen.",
    );
  if (text.length > 500) throw new ReviewError("Begründung: höchstens 500 Zeichen.");
  const [review] = await tx
    .select({ tenantId: reviews.tenantId, status: reviews.status })
    .from(reviews)
    .where(eq(reviews.id, reviewId))
    .for("update");
  if (!review || review.status === "unconfirmed")
    throw new ReviewError("Bewertung nicht gefunden.");
  const decided = await tx
    .update(reviewReports)
    .set({
      status: decision.action === "keep" ? "kept" : "hidden",
      decision: text,
      decidedAt: now,
    })
    .where(and(eq(reviewReports.reviewId, reviewId), eq(reviewReports.status, "open")))
    .returning({ id: reviewReports.id, email: reviewReports.email });
  if (decided.length === 0) throw new ReviewError("Zu dieser Bewertung ist keine Meldung offen.");
  if (decision.action === "hide")
    await tx.update(reviews).set({ status: "hidden", flag: text }).where(eq(reviews.id, reviewId));
  const withEmail = decided.filter((d) => d.email);
  if (withEmail.length > 0)
    await tx.insert(jobs).values(
      withEmail.map((d) => ({
        tenantId: review.tenantId,
        type: "mail",
        status: "queued" as const,
        payload: { template: "review_report_decision", reportId: d.id },
      })),
    );
  return decided.length;
}

/** Was die Mails zu einer Meldung brauchen (Hinweis an den Händler, Entscheidung an den Melder) */
export async function reportMailContext(tx: Tx, reportId: string) {
  const [row] = await tx
    .select({
      reason: reviewReports.reason,
      details: reviewReports.details,
      email: reviewReports.email,
      status: reviewReports.status,
      decision: reviewReports.decision,
      reviewName: reviews.name,
      reviewRating: reviews.rating,
      reviewTitle: reviews.title,
      reviewBody: reviews.body,
      productTitle: products.title,
    })
    .from(reviewReports)
    .innerJoin(reviews, eq(reviews.id, reviewReports.reviewId))
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviewReports.id, reportId));
  return row ?? null;
}

/** Nach der Rückmeldung braucht es die Adresse nicht mehr */
export async function forgetReporterEmail(tx: Tx, reportId: string): Promise<void> {
  await tx
    .update(reviewReports)
    .set({ email: null })
    .where(and(eq(reviewReports.id, reportId), isNotNull(reviewReports.email)));
}
