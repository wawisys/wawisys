import { z } from "zod";
import {
  applyGroupPrices,
  getCustomerGroup,
  groupPriceList,
  planGroupPrices,
  withTenant,
} from "@wawisys/db";
import { apiError, apiJson, authenticate, paging, readJson } from "@/lib/api/context";
import { groupPricesSchema, zodDetails } from "@/lib/api/schemas";
import { groupPriceJson } from "@/lib/api/serialize";
import { db } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

const notFound = () => apiError(404, "not_found", "Kundengruppe nicht gefunden.");

/** GET /api/v1/customer-groups/{id}/prices – Varianten mit eigenem Preis oder eigener Staffel */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return notFound();
  const { limit, offset } = paging(new URL(request.url));
  const rows = await withTenant(db, ctx.tenantId, async (tx) =>
    (await getCustomerGroup(tx, id.data)) ? groupPriceList(tx, id.data, { limit, offset }) : null,
  );
  return rows ? apiJson({ data: rows.map(groupPriceJson), limit, offset }) : notFound();
}

/**
 * PATCH /api/v1/customer-groups/{id}/prices – Preise und Staffeln per SKU, immer brutto. Ganz oder
 * gar nicht: Bei einem Fehler wird nichts gespeichert.
 */
export async function PATCH(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "customers:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return notFound();
  const parsed = groupPricesSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return apiError(422, "invalid", "Ungültige Eingabe.", zodDetails(parsed.error));
  const plan = await withTenant(db, ctx.tenantId, async (tx) => {
    if (!(await getCustomerGroup(tx, id.data))) return null;
    const planned = await planGroupPrices(
      tx,
      id.data,
      parsed.data.prices.map((p, i) => ({
        line: i + 1,
        sku: p.sku,
        price: p.price_gross,
        tiers: p.tiers?.map((t) =>
          "percent" in t
            ? { minQuantity: t.min_quantity, percent: t.percent }
            : { minQuantity: t.min_quantity, priceGross: t.price_gross },
        ),
      })),
      { net: false },
    );
    if (planned.problems.length === 0) await applyGroupPrices(tx, ctx.tenantId, id.data, planned);
    return planned;
  });
  if (!plan) return notFound();
  if (plan.problems.length > 0)
    return apiError(
      422,
      "invalid",
      "Nichts gespeichert – bitte die Fehler beheben.",
      plan.problems.map((p) => ({ path: `prices.${p.line - 1}`, message: p.message })),
    );
  return apiJson({ data: { updated: plan.changes.length } });
}
