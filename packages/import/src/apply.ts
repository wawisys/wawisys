import {
  bookStock,
  findOrCreateCategory,
  findVariantsBySkus,
  getProduct,
  BatchError,
  CustomerGroupError,
  importSupplierItem,
  PurchaseError,
  setBatchStock,
  setBatchTracked,
  replacePublicTiers,
  saveProduct,
  SetError,
  SlugTakenError,
  setMinStock,
  setStockBin,
  defaultWarehouseId,
  warehouseStockFor,
  type ProductInput,
  type Tx,
  type VariantInput,
} from "@wawisys/db";
import { MAX_VARIANTS, normalizeOptions, type ProductOption } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";

/*
 * Eine Artikelgruppe anwenden – in der Transaktion des Aufrufers (withTenant). Wirft bei
 * Fehlern; der Aufrufer rollt dann nur diese Gruppe zurück und macht weiter.
 *
 * Neu: Artikel mit allen Varianten anlegen (Preis Pflicht).
 * Bekannt (eine SKU existiert): Artikel aktualisieren – Optionswerte und Varianten werden
 * zusammengeführt, nichts wird gelöscht; leere Zellen lassen alte Werte stehen.
 */

export class ImportGroupError extends Error {}

export interface ApplyContext {
  tenantId: string;
  smallBusiness: boolean;
  userId: string | null;
  /** Für die Notiz im Lagerjournal */
  filename: string;
}

function mergeOptions(existing: ProductOption[], incoming: ProductOption[]): ProductOption[] {
  const merged = existing.map((o) => ({ name: o.name, values: [...o.values] }));
  for (const option of incoming) {
    const target = merged.find((o) => o.name === option.name);
    if (target) target.values.push(...option.values.filter((v) => !target.values.includes(v)));
    else merged.push({ name: option.name, values: [...option.values] });
  }
  return normalizeOptions(merged);
}

export async function applyGroup(
  tx: Tx,
  group: ImportGroup,
  ctx: ApplyContext,
): Promise<{ outcome: "created" | "updated"; productId: string; suppliersCreated: number }> {
  const found = await findVariantsBySkus(
    tx,
    group.variants.map((v) => v.sku),
  );
  const productIds = [...new Set(found.map((f) => f.productId))];
  if (productIds.length > 1) {
    throw new ImportGroupError("Die SKUs dieser Gruppe gehören zu verschiedenen Artikeln.");
  }
  const tax = (rate: number | null, fallback: number) =>
    ctx.smallBusiness ? 0 : (rate ?? fallback);
  const categoryId = group.category
    ? await findOrCreateCategory(tx, ctx.tenantId, group.category)
    : null;

  const seo = {
    brand: group.brand,
    partNumbers: group.partNumbers,
    fitsModels: group.fitsModels,
    searchKeywords: group.searchKeywords,
    seoTitle: group.seoTitle,
    seoDescription: group.seoDescription,
    seoKeyword: group.seoKeyword,
  };
  let input: ProductInput;
  let outcome: "created" | "updated";
  if (productIds.length === 0) {
    if (!group.title) throw new ImportGroupError("Titel fehlt (neuer Artikel).");
    const missingPrice = group.variants.find((v) => v.priceGross === null);
    if (missingPrice)
      throw new ImportGroupError(`Preis fehlt (Zeile ${missingPrice.line}, neue Variante).`);
    input = {
      slug: group.slug ?? null,
      slugExact: group.slugExact,
      title: group.title,
      description: group.description ?? "",
      ...seo,
      categoryId,
      active: group.active ?? true,
      options: normalizeOptions(group.options),
      variants: group.variants.map((v) => ({
        optionValues: v.optionValues,
        sku: v.sku,
        ean: v.ean,
        priceGross: v.priceGross!,
        taxRate: tax(v.taxRate, 19),
        weight: v.weight,
        content: v.content ?? null,
      })),
    };
    outcome = "created";
  } else {
    const product = (await getProduct(tx, productIds[0]!))!;
    const options = mergeOptions(product.options, group.options);
    const bySku = new Map(group.variants.map((v) => [v.sku, v]));
    const variants: VariantInput[] = product.variants.map((existing) => {
      const incoming = bySku.get(existing.sku);
      bySku.delete(existing.sku);
      return {
        id: existing.id,
        optionValues:
          incoming && Object.keys(incoming.optionValues).length
            ? incoming.optionValues
            : existing.optionValues,
        sku: existing.sku,
        ean: incoming?.ean ?? existing.ean,
        priceGross: incoming?.priceGross ?? existing.priceGross,
        taxRate: tax(incoming?.taxRate ?? null, existing.taxRate),
        // Ohne Gewicht in der Datei bleibt das bisherige
        weight: incoming?.weight ?? undefined,
        // Ohne Inhalt in der Datei bleibt der bisherige
        content: incoming?.content ?? undefined,
      };
    });
    for (const v of bySku.values()) {
      if (v.priceGross === null)
        throw new ImportGroupError(`Preis fehlt (Zeile ${v.line}, neue Variante).`);
      variants.push({
        optionValues: v.optionValues,
        sku: v.sku,
        ean: v.ean,
        priceGross: v.priceGross,
        taxRate: tax(v.taxRate, 19),
        weight: v.weight,
        content: v.content ?? null,
      });
    }
    // Jede Variante braucht einen Wert für jede Option (auch die schon vorhandenen)
    for (const v of variants) {
      const gap = options.find((o) => !v.optionValues[o.name]);
      if (gap) throw new ImportGroupError(`Variante ${v.sku} hat keinen Wert für „${gap.name}“.`);
    }
    input = {
      id: product.id,
      slug: group.slugExact ? group.slug : null,
      title: group.title ?? product.title,
      description: group.description ?? product.description,
      ...seo,
      categoryId: categoryId ?? product.categoryId,
      active: group.active ?? product.active,
      options,
      variants,
    };
    outcome = "updated";
  }
  if (input.variants.length > MAX_VARIANTS)
    throw new ImportGroupError(`Mehr als ${MAX_VARIANTS} Varianten.`);

  let productId: string;
  try {
    productId = await saveProduct(tx, ctx.tenantId, input);
  } catch (error) {
    // Set (J): keine Varianten, Inhalte nicht löschbar – als Fehler der Gruppe melden
    if (error instanceof SetError || error instanceof SlugTakenError)
      throw new ImportGroupError(error.message);
    throw error;
  }

  // Bestand und Mindestbestand
  const saved = (await getProduct(tx, productId))!;
  // Staffelpreise für alle Kunden (C16)
  const variantIds = new Map(saved.variants.map((v) => [v.sku, v.id]));
  try {
    await replacePublicTiers(tx, ctx.tenantId, productId, {
      percent: group.tiers,
      fixed: new Map(
        group.variants.flatMap((v) =>
          v.tiers ? [[variantIds.get(v.sku)!, v.tiers] as const] : [],
        ),
      ),
    });
  } catch (error) {
    if (error instanceof CustomerGroupError) throw new ImportGroupError(error.message);
    throw error;
  }
  // Sets haben keinen eigenen Bestand (er ergibt sich aus den Inhalten) – Bestandsspalte übergehen
  if (saved.isSet) return { outcome, productId, suppliersCreated: 0 };
  const idBySku = variantIds;
  const withStock = group.variants.filter((v) => v.stock !== null);
  // Bestand aus der Datei = Bestand im Standard-Lager (weitere Lager bleiben unberührt)
  const warehouseId = await defaultWarehouseId(tx, ctx.tenantId);
  const current = await warehouseStockFor(
    tx,
    withStock.map((v) => idBySku.get(v.sku)!),
  );
  for (const v of group.variants) {
    const variantId = idBySku.get(v.sku)!;
    if (v.stock !== null) {
      const delta = v.stock - (current.get(variantId)?.get(warehouseId) ?? 0);
      if (delta !== 0) {
        await bookStock(tx, ctx.tenantId, {
          variantId,
          warehouseId,
          quantity: delta,
          reason: "correction",
          note: `Import ${ctx.filename}`.slice(0, 200),
          userId: ctx.userId,
        });
      }
    }
    if (v.minStock !== null) await setMinStock(tx, variantId, v.minStock);
    if (v.bin) await setStockBin(tx, ctx.tenantId, { variantId, warehouseId, bin: v.bin });
  }
  // Chargen (M4): Bestand je Charge im Standard-Lager; mit Charge gilt die Chargenpflicht
  const batched = group.variants.filter((v) => v.batches?.length);
  if (batched.length > 0 && !saved.batchTracked) await setBatchTracked(tx, productId, true);
  for (const v of batched) {
    for (const b of v.batches!) {
      try {
        await setBatchStock(tx, ctx.tenantId, {
          variantId: idBySku.get(v.sku)!,
          warehouseId,
          number: b.number,
          bestBefore: b.bestBefore,
          target: b.stock,
          note: `Import ${ctx.filename}`.slice(0, 200),
          userId: ctx.userId,
        });
      } catch (error) {
        if (error instanceof BatchError)
          throw new ImportGroupError(`${v.sku} (Zeile ${b.line}): ${error.message}`);
        throw error;
      }
    }
  }

  // Einkaufsdaten (K5): Lieferant finden oder anlegen, Zuordnung überschreiben
  let suppliersCreated = 0;
  for (const v of group.variants) {
    if (!v.supplier) continue;
    try {
      const { supplierCreated } = await importSupplierItem(
        tx,
        ctx.tenantId,
        idBySku.get(v.sku)!,
        v.supplier,
      );
      if (supplierCreated) suppliersCreated++;
    } catch (error) {
      if (error instanceof PurchaseError) throw new ImportGroupError(`${v.sku}: ${error.message}`);
      throw error;
    }
  }
  return { outcome, productId, suppliersCreated };
}
