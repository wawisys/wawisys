import {
  bookStock,
  findVariantsBySkus,
  findWarehouse,
  NegativeStockError,
  SetStockError,
  schema,
  withTenant,
  eq,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, readJson } from "@/lib/api/context";
import { stockMovementSchema, zodDetails } from "@/lib/api/schemas";
import { db } from "@/lib/db";

/** POST /api/v1/stock/movements – Bestand buchen (Wareneingang, Korrektur, Schwund) */
export async function POST(request: Request) {
  const ctx = await authenticate(request, "stock:write");
  if (ctx instanceof Response) return ctx;
  const parsed = stockMovementSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const body = parsed.data;
  try {
    const result = await withTenant(db, ctx.tenantId, async (tx) => {
      const [variant] = body.variant_id
        ? await tx
            .select({ id: schema.variants.id, sku: schema.variants.sku })
            .from(schema.variants)
            .where(eq(schema.variants.id, body.variant_id))
        : await findVariantsBySkus(tx, [body.sku!]);
      if (!variant) return null;
      const warehouse = body.warehouse ? await findWarehouse(tx, body.warehouse) : null;
      if (body.warehouse && !warehouse) return "no_warehouse" as const;
      const onHand = await bookStock(tx, ctx.tenantId, {
        variantId: variant.id,
        warehouseId: warehouse?.id ?? null,
        quantity: body.quantity,
        reason: body.reason,
        note: body.note ?? "API",
      });
      return { variant_id: variant.id, sku: variant.sku, on_hand: onHand };
    });
    if (result === "no_warehouse") return apiError(404, "not_found", "Lager nicht gefunden.");
    return result
      ? apiJson({ data: result }, 201)
      : apiError(404, "not_found", "Variante nicht gefunden.");
  } catch (error) {
    if (error instanceof NegativeStockError)
      return apiError(409, "insufficient_stock", "Der Bestand würde negativ.");
    if (error instanceof SetStockError) return apiError(409, "set_without_stock", error.message);
    throw error;
  }
}
