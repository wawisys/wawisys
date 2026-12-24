import { z } from "zod";
import {
  getReviewJson,
  REVIEW_REPLY_MAX,
  replyToReview,
  ReviewError,
  withTenant,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { zodDetails } from "@/lib/api/schemas";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  reply: z
    .string("reply: Text (leer entfernt die Antwort).")
    .max(REVIEW_REPLY_MAX, `reply: höchstens ${REVIEW_REPLY_MAX} Zeichen.`),
  notify: z.boolean("notify: true oder false.").default(true),
});

/**
 * POST /api/v1/reviews/{id}/reply (R5) – öffentliche Antwort setzen, ändern oder mit leerem Text
 * entfernen. Wie im Admin: mit notify (Standard) bekommt die Person eine Mail.
 */
export async function POST(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "reviews:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Bewertung nicht gefunden.");
  const parsed = bodySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  try {
    const review = await withTenant(db, ctx.tenantId, async (tx) => {
      await replyToReview(tx, id.data, parsed.data.reply, { notify: parsed.data.notify });
      return getReviewJson(tx, id.data);
    });
    return review
      ? apiJson({ data: review })
      : apiError(404, "not_found", "Bewertung nicht gefunden.");
  } catch (error) {
    if (error instanceof ReviewError)
      return error.message.includes("nicht gefunden")
        ? apiError(404, "not_found", error.message)
        : apiError(422, "invalid", error.message);
    throw error;
  }
}
