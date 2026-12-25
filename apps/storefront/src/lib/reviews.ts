import {
  answerFilters,
  getReviewSettings,
  isReviewSort,
  listProductQuestions,
  listProductReviews,
  productQuestionCount,
  productReviewPhotos,
  productReviewSummary,
  questionsForProduct,
  withTenant,
  type AnswerFilter,
  type PublicQuestion,
  type PublicReview,
  type ReviewQuestionRule,
  type ReviewSettings,
  type ReviewSort,
  type ReviewSummary,
} from "@wawisys/db";
import { db } from "./db";
import type { Front } from "./front";

/*
 * Bewertungen eines Artikels für die Produktseite (Phase R1). Filter kommen aus der Adresse. Seit
 * R4 dazu die Shopbewertungen und die beantworteten Kundenfragen für die Reiter.
 */

export const REVIEW_TABS = ["bewertungen", "shop", "fragen"] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];

export interface ReviewQuery {
  sterne?: string;
  sortierung?: string;
  anzahl?: string;
  bewertung?: string;
  /** Filter nach einer Antwort auf eine eigene Frage (R3) */
  frage?: string;
  antwort?: string;
  /** Reiter (R4): bewertungen (Standard), shop, fragen */
  reiter?: string;
}

export interface ProductReviews {
  settings: ReviewSettings;
  summary: ReviewSummary;
  reviews: PublicReview[];
  photos: Awaited<ReturnType<typeof productReviewPhotos>>;
  stars: number | null;
  sort: ReviewSort;
  limit: number;
  /** Eigene Fragen für das Formular und die Filter danach (R3) */
  questions: ReviewQuestionRule[];
  answerFilters: AnswerFilter[];
  answer: { questionId: string; value: string } | null;
  /** Rückmeldung nach der Bestätigung (?bewertung=…) */
  notice: (typeof NOTICES)[number] | null;
  tab: ReviewTab;
  /** Shopbewertungen für den Reiter „Shop“ (R4): Zusammenfassung und die neuesten fünf */
  shop: { summary: ReviewSummary; reviews: PublicReview[] };
  /** Beantwortete Kundenfragen (R4) */
  customerQuestions: PublicQuestion[];
  questionCount: number;
}

const NOTICES = ["veroeffentlicht", "pruefung", "kein-kauf", "frage"] as const;

/** null, wenn Bewertungen im Shop aus sind */
export async function loadProductReviews(
  front: Front,
  productId: string,
  query: ReviewQuery,
): Promise<ProductReviews | null> {
  return withTenant(db, front.shop.tenantId, async (tx) => {
    const settings = await getReviewSettings(tx);
    if (!settings.enabled) return null;
    const starsValue = Number(query.sterne);
    const stars =
      Number.isInteger(starsValue) && starsValue >= 1 && starsValue <= 5 ? starsValue : null;
    const sort = isReviewSort(query.sortierung) ? query.sortierung : "relevant";
    const limit = Math.min(100, Math.max(10, Math.floor(Number(query.anzahl) || 10)));
    const filters = await answerFilters(tx, productId);
    // Nur Antworten, die es als Filter gibt – alles andere wird ignoriert
    const answer =
      filters
        .find((f) => f.questionId === query.frage)
        ?.options.some((o) => o.value === query.antwort) &&
      query.frage &&
      query.antwort
        ? { questionId: query.frage, value: query.antwort }
        : null;
    const tab = REVIEW_TABS.find((t) => t === query.reiter) ?? "bewertungen";
    const [summary, reviews, photos, questions] = await Promise.all([
      productReviewSummary(tx, productId),
      listProductReviews(tx, productId, { stars, sort, limit, answer }),
      productReviewPhotos(tx, productId),
      questionsForProduct(tx, productId),
    ]);
    // Die Reiter brauchen nur ihre Anzahl; die Listen lädt nur der gewählte
    const shopSummary = await productReviewSummary(tx, null);
    const shopReviews =
      tab === "shop" ? await listProductReviews(tx, null, { sort: "neueste", limit: 5 }) : [];
    const questionCount = await productQuestionCount(tx, productId);
    const customerQuestions = tab === "fragen" ? await listProductQuestions(tx, productId, 50) : [];
    const notice = NOTICES.find((n) => n === query.bewertung) ?? null;
    return {
      settings,
      summary,
      reviews,
      photos,
      stars,
      sort,
      limit,
      questions,
      answerFilters: filters,
      answer,
      notice,
      tab,
      shop: { summary: shopSummary, reviews: shopReviews },
      customerQuestions,
      questionCount,
    };
  });
}
