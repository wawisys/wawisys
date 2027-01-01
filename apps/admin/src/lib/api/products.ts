import type { z } from "zod";
import {
  findVariantsBySkus,
  getProduct,
  listCategories,
  listProductImages,
  schema,
  availableStock,
  setSeoFields,
  tiersForProducts,
  withTenant,
  type Tx,
} from "@wawisys/db";
import { applyGroup } from "@wawisys/import";
import { db } from "../db";
import { toImportGroup, type productUpsertSchema } from "./schemas";
import { productJson } from "./serialize";

/** Artikel samt Kategorie-Name, Bestand und Bildern in API-Form; null, wenn es ihn nicht gibt. */
export async function loadProductJson(tx: Tx, id: string, categoryNames?: Map<string, string>) {
  const product = await getProduct(tx, id);
  if (!product) return null;
  const names = categoryNames ?? new Map((await listCategories(tx)).map((c) => [c.id, c.name]));
  // Sets (J): so oft, wie die Inhalte reichen
  const stock = await availableStock(
    tx,
    product.variants.map((v) => v.id),
  );
  const images = await listProductImages(tx, id);
  return productJson(
    {
      ...product,
      categoryName: product.categoryId ? (names.get(product.categoryId) ?? null) : null,
    },
    stock,
    images,
    (await tiersForProducts(tx, [id], null)).get(id) ?? [],
  );
}

/**
 * Anlegen oder aktualisieren per SKU (wie der CSV-Import) – für REST-API und Claude-MCP.
 * Wirft ImportGroupError bzw. eine Unique-Verletzung, die der Aufrufer übersetzt.
 */
export async function upsertProduct(
  tenantId: string,
  body: z.infer<typeof productUpsertSchema>,
  source: string,
) {
  return withTenant(db, tenantId, async (tx) => {
    const [tenant] = await tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants);
    const group = toImportGroup(body);
    const { outcome } = await applyGroup(tx, group, {
      tenantId,
      smallBusiness: tenant?.taxMode === "small_business",
      userId: null,
      filename: source,
    });
    const [variant] = await findVariantsBySkus(tx, [group.variants[0]!.sku]);
    // Häufige Fragen kennt der CSV-Import nicht – hier direkt am Artikel
    if (body.faq) await setSeoFields(tx, "product", variant!.productId, { seoFaq: body.faq });
    return { outcome, product: await loadProductJson(tx, variant!.productId) };
  });
}
