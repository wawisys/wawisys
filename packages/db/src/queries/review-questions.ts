import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  parseQuestionOptions,
  REVIEW_QUESTION_LABEL_MAX,
  REVIEW_QUESTION_OPTION_MAX,
  REVIEW_QUESTION_OPTIONS,
  type ReviewAnswerInput,
  type ReviewQuestionKind,
  type ReviewQuestionRule,
} from "../review-rules.js";
import { products, reviewAnswers, reviewQuestions, reviews } from "../schema/index.js";

/* Eigene Fragen im Bewertungsformular (Phase R3). Alle Funktionen erwarten withTenant. */

export type ReviewQuestion = typeof reviewQuestions.$inferSelect;

export class ReviewQuestionError extends Error {}

export interface ReviewQuestionInput {
  kind: ReviewQuestionKind;
  label: string;
  /** Eine Antwort je Zeile (nur bei „Auswahl“) */
  options: string;
  required: boolean;
  categoryIds: string[];
  position: number;
  active: boolean;
}

export async function listReviewQuestions(tx: Tx): Promise<ReviewQuestion[]> {
  return tx
    .select()
    .from(reviewQuestions)
    .orderBy(asc(reviewQuestions.position), asc(reviewQuestions.createdAt));
}

export async function getReviewQuestion(tx: Tx, id: string): Promise<ReviewQuestion | null> {
  const [row] = await tx.select().from(reviewQuestions).where(eq(reviewQuestions.id, id));
  return row ?? null;
}

/** Anlegen (id null) oder ändern; prüft Bezeichnung und Optionen */
export async function saveReviewQuestion(
  tx: Tx,
  tenantId: string,
  id: string | null,
  input: ReviewQuestionInput,
): Promise<string> {
  const label = input.label.trim().replace(/\s+/g, " ");
  if (!label || label.length > REVIEW_QUESTION_LABEL_MAX)
    throw new ReviewQuestionError(`Frage: 1 bis ${REVIEW_QUESTION_LABEL_MAX} Zeichen.`);
  const options = input.kind === "choice" ? parseQuestionOptions(input.options) : [];
  if (input.kind === "choice") {
    if (
      options.length < REVIEW_QUESTION_OPTIONS.min ||
      options.length > REVIEW_QUESTION_OPTIONS.max
    )
      throw new ReviewQuestionError(
        `Bitte ${REVIEW_QUESTION_OPTIONS.min} bis ${REVIEW_QUESTION_OPTIONS.max} Antworten angeben, eine je Zeile.`,
      );
    if (options.some((o) => o.length > REVIEW_QUESTION_OPTION_MAX))
      throw new ReviewQuestionError(
        `Jede Antwort höchstens ${REVIEW_QUESTION_OPTION_MAX} Zeichen.`,
      );
  }
  const values = {
    kind: input.kind,
    label,
    options,
    required: input.required,
    categoryIds: [...new Set(input.categoryIds)],
    position: input.position,
    active: input.active,
  };
  if (id) {
    const rows = await tx
      .update(reviewQuestions)
      .set(values)
      .where(eq(reviewQuestions.id, id))
      .returning({ id: reviewQuestions.id });
    if (rows.length === 0) throw new ReviewQuestionError("Frage nicht gefunden.");
    return id;
  }
  const [row] = await tx
    .insert(reviewQuestions)
    .values({ tenantId, ...values })
    .returning({ id: reviewQuestions.id });
  return row!.id;
}

/** Löschen – die Antworten darauf verschwinden mit */
export async function deleteReviewQuestion(tx: Tx, id: string): Promise<void> {
  await tx.delete(reviewQuestions).where(eq(reviewQuestions.id, id));
}

const appliesTo = (categoryId: unknown) =>
  sql`(cardinality(${reviewQuestions.categoryIds}) = 0 or ${categoryId}::uuid = any(${reviewQuestions.categoryIds}))`;

/** Aktive Fragen, die für diesen Artikel gelten (alle bzw. passende Kategorie) */
export async function questionsForProduct(
  tx: Tx,
  productId: string,
): Promise<ReviewQuestionRule[]> {
  const [product] = await tx
    .select({ categoryId: products.categoryId })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) return [];
  return tx
    .select({
      id: reviewQuestions.id,
      kind: reviewQuestions.kind,
      label: reviewQuestions.label,
      options: reviewQuestions.options,
      required: reviewQuestions.required,
    })
    .from(reviewQuestions)
    .where(and(eq(reviewQuestions.active, true), appliesTo(product.categoryId)))
    .orderBy(asc(reviewQuestions.position), asc(reviewQuestions.createdAt));
}

/** Antworten zur neuen Bewertung speichern (schon geprüft mit parseReviewAnswers) */
export async function saveReviewAnswers(
  tx: Tx,
  tenantId: string,
  reviewId: string,
  answers: ReviewAnswerInput[],
): Promise<void> {
  if (answers.length === 0) return;
  await tx
    .insert(reviewAnswers)
    .values(answers.map((a) => ({ tenantId, reviewId, questionId: a.questionId, value: a.value })))
    .onConflictDoNothing();
}

export interface ShownAnswer {
  questionId: string;
  label: string;
  kind: ReviewQuestionKind;
  value: string;
}

/** Antworten je Bewertung in der Reihenfolge der Fragen */
export async function answersFor(tx: Tx, reviewIds: string[]): Promise<Map<string, ShownAnswer[]>> {
  const map = new Map<string, ShownAnswer[]>();
  if (reviewIds.length === 0) return map;
  const rows = await tx
    .select({
      reviewId: reviewAnswers.reviewId,
      questionId: reviewQuestions.id,
      label: reviewQuestions.label,
      kind: reviewQuestions.kind,
      value: reviewAnswers.value,
    })
    .from(reviewAnswers)
    .innerJoin(reviewQuestions, eq(reviewQuestions.id, reviewAnswers.questionId))
    .where(inArray(reviewAnswers.reviewId, reviewIds))
    .orderBy(asc(reviewQuestions.position), asc(reviewQuestions.createdAt));
  for (const { reviewId, ...answer } of rows) {
    const list = map.get(reviewId) ?? [];
    list.push(answer);
    map.set(reviewId, list);
  }
  return map;
}

export interface AnswerFilter {
  questionId: string;
  label: string;
  options: { value: string; count: number }[];
}

/**
 * Filter für den Shop: je Auswahl-Frage dieses Artikels die Antworten mit der Zahl veröffentlichter
 * Bewertungen. Fragen ohne eine einzige Antwort fallen weg.
 */
export async function answerFilters(tx: Tx, productId: string): Promise<AnswerFilter[]> {
  const rows = await tx
    .select({
      questionId: reviewQuestions.id,
      label: reviewQuestions.label,
      options: reviewQuestions.options,
      value: reviewAnswers.value,
      count: sql<number>`count(*)::int`,
    })
    .from(reviewAnswers)
    .innerJoin(reviewQuestions, eq(reviewQuestions.id, reviewAnswers.questionId))
    .innerJoin(reviews, eq(reviews.id, reviewAnswers.reviewId))
    .where(
      and(
        eq(reviews.productId, productId),
        eq(reviews.status, "published"),
        eq(reviewQuestions.kind, "choice"),
        eq(reviewQuestions.active, true),
      ),
    )
    .groupBy(
      reviewQuestions.id,
      reviewQuestions.label,
      reviewQuestions.options,
      reviewQuestions.position,
      reviewQuestions.createdAt,
      reviewAnswers.value,
    )
    .orderBy(asc(reviewQuestions.position), asc(reviewQuestions.createdAt));
  const filters = new Map<string, AnswerFilter & { order: string[] }>();
  for (const row of rows) {
    const filter = filters.get(row.questionId) ?? {
      questionId: row.questionId,
      label: row.label,
      options: [],
      order: row.options,
    };
    // Antworten, die es als Option nicht mehr gibt, bleiben außen vor
    if (row.options.includes(row.value))
      filter.options.push({ value: row.value, count: row.count });
    filters.set(row.questionId, filter);
  }
  return [...filters.values()]
    .map(({ order, ...f }) => ({
      ...f,
      options: f.options.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value)),
    }))
    .filter((f) => f.options.length > 0);
}
