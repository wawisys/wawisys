import { z } from "zod";
import { getSubscriptionJson, withTenant } from "@wawisys/db";
import { apiError, apiJson, authenticate } from "@/lib/api/context";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/subscriptions/{id} */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "subscriptions:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  const subscription = id.success
    ? await withTenant(db, ctx.tenantId, (tx) => getSubscriptionJson(tx, id.data))
    : null;
  return subscription
    ? apiJson({ data: subscription })
    : apiError(404, "not_found", "Abo nicht gefunden.");
}
