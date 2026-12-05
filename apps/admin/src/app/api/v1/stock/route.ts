import { listStockOverview, withTenant } from "@wawisys/db";
import { apiJson, authenticate, paging } from "@/lib/api/context";
import { db } from "@/lib/db";

/** GET /api/v1/stock?q=&low=1&limit=&offset= – Bestand je Variante */
export async function GET(request: Request) {
  const ctx = await authenticate(request, "stock:read");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { limit, offset } = paging(url);
  const rows = await withTenant(db, ctx.tenantId, (tx) =>
    listStockOverview(tx, {
      q: url.searchParams.get("q") ?? undefined,
      lowOnly: url.searchParams.get("low") === "1",
    }),
  );
  const data = rows.slice(offset, offset + limit).map((r) => ({
    variant_id: r.variantId,
    product_id: r.productId,
    sku: r.sku,
    title: r.productTitle,
    option_values: r.optionValues,
    on_hand: r.onHand,
    min_stock: r.minStock,
    low: r.low,
  }));
  return apiJson({ data, limit, offset, total: rows.length });
}
