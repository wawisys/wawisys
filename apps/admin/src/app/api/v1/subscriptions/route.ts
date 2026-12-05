import { z } from "zod";
import { listSubscriptionsJson, withTenant } from "@wawisys/db";
import { apiError, apiJson, authenticate, paging } from "@/lib/api/context";
import { db } from "@/lib/db";

const filterSchema = z.object({
  status: z.enum(["active", "paused", "cancelled", "ended", "failed"]).optional(),
  customer_id: z.uuid().optional(),
});

/** GET /api/v1/subscriptions – Kundenabos, neueste zuerst (S9) */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "subscriptions:read");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const filter = filterSchema.safeParse({
    status: url.searchParams.get("status") ?? undefined,
    customer_id: url.searchParams.get("customer_id") ?? undefined,
  });
  if (!filter.success)
    return apiError(422, "invalid", "status oder customer_id ungültig.", filter.error.issues);
  const { limit, offset } = paging(url);
  const data = await withTenant(db, ctx.tenantId, (tx) =>
    listSubscriptionsJson(tx, {
      status: filter.data.status,
      customerId: filter.data.customer_id,
      limit,
      offset,
    }),
  );
  return apiJson({ data, limit, offset });
}
