import { z } from "zod";
import { listReviewsJson, withTenant } from "@wawisys/db";
import { apiError, apiJson, authenticate, paging } from "@/lib/api/context";
import { db } from "@/lib/db";

const filterSchema = z.object({
  status: z.enum(["pending", "published", "hidden"]).optional(),
  product_id: z.uuid().optional(),
  type: z.enum(["product", "shop"]).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  since: z.iso.datetime({ offset: true }).optional(),
  unanswered: z.enum(["true", "false"]).optional(),
});

/** GET /api/v1/reviews – bestätigte Bewertungen, neueste zuerst (R5) */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "reviews:read");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const q = (name: string) => url.searchParams.get(name) ?? undefined;
  const filter = filterSchema.safeParse({
    status: q("status"),
    product_id: q("product_id"),
    type: q("type"),
    rating: q("rating"),
    since: q("since"),
    unanswered: q("unanswered"),
  });
  if (!filter.success)
    return apiError(
      422,
      "invalid",
      "status, product_id, type, rating, since oder unanswered ungültig.",
      filter.error.issues,
    );
  const { limit, offset } = paging(url);
  const f = filter.data;
  const data = await withTenant(db, ctx.tenantId, (tx) =>
    listReviewsJson(tx, {
      status: f.status,
      productId: f.product_id,
      kind: f.type,
      stars: f.rating,
      since: f.since ? new Date(f.since) : undefined,
      unanswered: f.unanswered === "true",
      limit,
      offset,
    }),
  );
  return apiJson({ data, limit, offset });
}
