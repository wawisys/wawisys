import { LimitError, listCategories, listProducts, withTenant } from "@wawisys/db";
import { ImportGroupError } from "@wawisys/import";
import { apiError, apiJson, authenticate, paging, readJson } from "@/lib/api/context";
import { loadProductJson, upsertProduct } from "@/lib/api/products";
import { productUpsertSchema, zodDetails } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/signup";

/** GET /api/v1/products?q=&status=active|inactive&limit=&offset= */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "products:read");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { limit, offset } = paging(url);
  const status = url.searchParams.get("status");
  const data = await withTenant(db, ctx.tenantId, async (tx) => {
    const items = await listProducts(
      tx,
      {
        q: url.searchParams.get("q") ?? undefined,
        status: status === "active" || status === "inactive" ? status : undefined,
      },
      { limit, offset },
    );
    const names = new Map((await listCategories(tx)).map((c) => [c.id, c.name]));
    const products = [];
    for (const item of items) products.push(await loadProductJson(tx, item.id, names));
    return products;
  });
  return apiJson({ data, limit, offset });
}

/**
 * POST /api/v1/products – anlegen oder aktualisieren per SKU (wie der CSV-Import).
 * 201 = neu angelegt, 200 = aktualisiert.
 */
export async function POST(request: Request) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const parsed = productUpsertSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  try {
    const result = await upsertProduct(ctx.tenantId, parsed.data, "API");
    return apiJson({ data: result.product }, result.outcome === "created" ? 201 : 200);
  } catch (error) {
    if (error instanceof ImportGroupError) return apiError(422, "invalid", error.message);
    if (error instanceof LimitError) return apiError(403, "limit_reached", error.message);
    if (isUniqueViolation(error))
      return apiError(409, "conflict", "Eine SKU gehört bereits zu einem anderen Artikel.");
    throw error;
  }
}
