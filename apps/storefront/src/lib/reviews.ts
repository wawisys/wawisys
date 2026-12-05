import {
  answerFilters,
  getReviewSettings,
  isReviewSort,
  listProductReviews,
  productReviewPhotos,
  productReviewSummary,
  questionsForProduct,
  withTenant,
  type AnswerFilter,
  type PublicReview,
  type ReviewQuestionRule,
  type ReviewSettings,
  type ReviewSort,
  type ReviewSummary,
} from "@wawisys/db";
import { db } from "./db";
import type { Front } from "./front";

/* Bewertungen eines Artikels für die Produktseite (Phase R1). Filter kommen aus der Adresse. */

export interface ReviewQuery {
  sterne?: string;
  sortierung?: string;
  anzahl?: string;
  bewertung?: string;
  /** Filter nach einer Antwort auf eine eigene Frage (R3) */
  frage?: string;
  antwort?: string;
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
  notice: "veroeffentlicht" | "pruefung" | "kein-kauf" | null;
}

const NOTICES = ["veroeffentlicht", "pruefung", "kein-kauf"] as const;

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
    const [summary, reviews, photos, questions] = await Promise.all([
      productReviewSummary(tx, productId),
      listProductReviews(tx, productId, { stars, sort, limit, answer }),
      productReviewPhotos(tx, productId),
      questionsForProduct(tx, productId),
    ]);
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
    };
  });
}
