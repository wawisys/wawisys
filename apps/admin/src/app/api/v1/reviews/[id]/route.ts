import { z } from "zod";
import { getReviewJson, withTenant } from "@wawisys/db";
import { apiError, apiJson, authenticate } from "@/lib/api/context";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/reviews/{id} (R5) */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "reviews:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  const review = id.success
    ? await withTenant(db, ctx.tenantId, (tx) => getReviewJson(tx, id.data))
    : null;
  return review
    ? apiJson({ data: review })
    : apiError(404, "not_found", "Bewertung nicht gefunden.");
}
