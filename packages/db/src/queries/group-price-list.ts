import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import {
  fixedTierProblem,
  grossPrice,
  netPrice,
  TIER_MAX_COUNT,
  type ParsedTier,
} from "../group-price-rules.js";
import {
  customerGroupPrices,
  productPriceTiers,
  products,
  variantPriceTiers,
  variants,
} from "../schema/index.js";

/*
 * Preisliste einer Kundengruppe (Sprint C17) – für Datei und REST-API: erst planen (prüft und
 * rechnet, speichert nichts), dann anwenden. Was in der Liste fehlt, bleibt unverändert. Alle
 * Funktionen erwarten withTenant.
 */

export const GROUP_PRICE_MAX_ROWS = 5000;
const INSERT_ROWS = 1000;

export interface GroupPriceInput {
  /** Zeile der Datei bzw. Stelle im Aufruf – kommt in Meldungen zurück */
  line: number;
  sku: string;
  /** Cent je Stück; null = festen Preis entfernen, fehlt = unverändert */
  price?: number | null | undefined;
  /** Ersetzt die Staffel der Gruppe; [] = entfernen, fehlt = unverändert */
  tiers?: ParsedTier[] | undefined;
}

interface GroupPriceChange {
  variantId: string;
  price?: number | null | undefined;
  fixed?: { minQuantity: number; priceGross: number }[] | undefined;
}

export interface GroupPricePlan {
  changes: GroupPriceChange[];
  /** Prozentstufen je Artikel, ersetzt die der Gruppe */
  percent: Map<string, { minQuantity: number; percent: number }[]>;
  problems: { line: number; sku: string; message: string }[];
  /** Feste Preise, die nicht unter dem normalen Preis liegen – werden gespeichert, wirken aber nicht */
  ineffective: string[];
}

/**
 * Preisliste prüfen. `net`: Beträge sind netto (Gruppen mit Nettopreisen) und werden mit dem
 * Steuersatz der Variante brutto; ein unveränderter Nettobetrag behält den gespeicherten Cent.
 */
export async function planGroupPrices(
  tx: Tx,
  groupId: string,
  rows: GroupPriceInput[],
  options: { net: boolean },
): Promise<GroupPricePlan> {
  const plan: GroupPricePlan = { changes: [], percent: new Map(), problems: [], ineffective: [] };
  if (rows.length === 0) return plan;
  const found = await tx
    .select({
      id: variants.id,
      sku: variants.sku,
      productId: variants.productId,
      listPrice: variants.priceGross,
      taxRate: variants.taxRate,
      price: customerGroupPrices.priceGross,
      box: products.box,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(
      customerGroupPrices,
      and(eq(customerGroupPrices.variantId, variants.id), eq(customerGroupPrices.groupId, groupId)),
    )
    .where(inArray(variants.sku, [...new Set(rows.map((r) => r.sku))]));
  const bySku = new Map(found.map((v) => [v.sku, v]));
  const oldTiers = new Map<string, number>();
  if (options.net && found.length > 0)
    for (const t of await tx
      .select()
      .from(variantPriceTiers)
      .where(
        and(
          eq(variantPriceTiers.groupId, groupId),
          inArray(
            variantPriceTiers.variantId,
            found.map((v) => v.id),
          ),
        ),
      ))
      oldTiers.set(`${t.variantId}:${t.minQuantity}`, t.priceGross);

  const seen = new Map<string, number>();
  for (const row of rows) {
    const fail = (message: string) => plan.problems.push({ line: row.line, sku: row.sku, message });
    const first = seen.get(row.sku);
    if (first !== undefined) {
      fail(`Die Artikelnummer „${row.sku}“ steht schon in Zeile ${first}.`);
      continue;
    }
    seen.set(row.sku, row.line);
    const variant = bySku.get(row.sku);
    if (!variant) {
      fail(`Keine Variante mit der Artikelnummer „${row.sku}“.`);
      continue;
    }
    if (variant.box) {
      fail("Abo-Boxen haben keine Gruppenpreise.");
      continue;
    }
    const gross = (amount: number, old: number | null | undefined) => {
      if (!options.net) return amount;
      return old != null && netPrice(old, variant.taxRate) === amount
        ? old
        : grossPrice(amount, variant.taxRate);
    };
    const price = row.price == null ? row.price : gross(row.price, variant.price);
    if (price != null && (!Number.isInteger(price) || price < 1 || price > 100_000_000)) {
      fail("Der Preis muss über 0 € liegen.");
      continue;
    }
    const fixed: { minQuantity: number; priceGross: number }[] = [];
    const percent: { minQuantity: number; percent: number }[] = [];
    for (const t of row.tiers ?? []) {
      if ("percent" in t) percent.push(t);
      else
        fixed.push({
          minQuantity: t.minQuantity,
          priceGross: gross(t.priceGross, oldTiers.get(`${variant.id}:${t.minQuantity}`)),
        });
    }
    const tierError =
      fixed.map((t) => fixedTierProblem(t, variant.listPrice)).find((m) => m !== null) ??
      percentProblem(plan.percent.get(variant.productId) ?? [], percent);
    if (tierError) {
      fail(tierError);
      continue;
    }
    if (row.price === undefined && row.tiers === undefined) continue;
    if (row.tiers) {
      const known = plan.percent.get(variant.productId) ?? [];
      plan.percent.set(variant.productId, [
        ...known,
        ...percent.filter((t) => !known.some((k) => k.minQuantity === t.minQuantity)),
      ]);
    }
    if (price != null && price >= variant.listPrice) plan.ineffective.push(row.sku);
    plan.changes.push({ variantId: variant.id, price, fixed: row.tiers ? fixed : undefined });
  }
  return plan;
}

/** Prozente gelten für den ganzen Artikel: Zeilen seiner Varianten dürfen sich nicht widersprechen */
function percentProblem(
  known: { minQuantity: number; percent: number }[],
  added: { minQuantity: number; percent: number }[],
): string | null {
  for (const t of added) {
    const other = known.find((k) => k.minQuantity === t.minQuantity);
    if (other && other.percent !== t.percent)
      return `Staffel ab ${t.minQuantity} Stück: ${t.percent} %, in einer früheren Zeile ${other.percent} %. Prozente gelten für alle Varianten.`;
  }
  const steps = new Set([...known, ...added].map((t) => t.minQuantity));
  return steps.size > TIER_MAX_COUNT
    ? `Höchstens ${TIER_MAX_COUNT} Stufen je Artikel und Gruppe.`
    : null;
}

/** Geplante Änderungen speichern, in wenigen Abfragen auch bei langen Listen */
export async function applyGroupPrices(
  tx: Tx,
  tenantId: string,
  groupId: string,
  plan: Pick<GroupPricePlan, "changes" | "percent">,
): Promise<void> {
  const remove = plan.changes.filter((c) => c.price === null).map((c) => c.variantId);
  if (remove.length > 0)
    await tx
      .delete(customerGroupPrices)
      .where(
        and(
          eq(customerGroupPrices.groupId, groupId),
          inArray(customerGroupPrices.variantId, remove),
        ),
      );
  const prices = plan.changes.flatMap((c) =>
    c.price == null ? [] : [{ tenantId, groupId, variantId: c.variantId, priceGross: c.price }],
  );
  for (const rows of chunks(prices))
    await tx
      .insert(customerGroupPrices)
      .values(rows)
      .onConflictDoUpdate({
        target: [customerGroupPrices.groupId, customerGroupPrices.variantId],
        set: { priceGross: sql`excluded.price_gross`, updatedAt: new Date() },
      });

  const withTiers = plan.changes.filter((c) => c.fixed);
  if (withTiers.length > 0)
    await tx.delete(variantPriceTiers).where(
      and(
        eq(variantPriceTiers.groupId, groupId),
        inArray(
          variantPriceTiers.variantId,
          withTiers.map((c) => c.variantId),
        ),
      ),
    );
  for (const rows of chunks(
    withTiers.flatMap((c) =>
      c.fixed!.map((t) => ({ tenantId, groupId, variantId: c.variantId, ...t })),
    ),
  ))
    await tx.insert(variantPriceTiers).values(rows);

  const productIds = [...plan.percent.keys()];
  if (productIds.length > 0)
    await tx
      .delete(productPriceTiers)
      .where(
        and(
          eq(productPriceTiers.groupId, groupId),
          inArray(productPriceTiers.productId, productIds),
        ),
      );
  for (const rows of chunks(
    [...plan.percent].flatMap(([productId, tiers]) =>
      tiers.map((t) => ({ tenantId, groupId, productId, ...t })),
    ),
  ))
    await tx.insert(productPriceTiers).values(rows);
}

function chunks<T>(rows: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < rows.length; i += INSERT_ROWS) result.push(rows.slice(i, i + INSERT_ROWS));
  return result;
}

export interface GroupPriceListRow {
  variantId: string;
  sku: string;
  productTitle: string;
  label: string;
  taxRate: number;
  listPrice: number;
  /** Fester Preis der Gruppe (brutto, Cent); null = keiner */
  priceGross: number | null;
  /** Staffel der Gruppe: feste Preise der Variante und Prozente des Artikels */
  tiers: ParsedTier[];
}

/** Preisliste der Gruppe: alle Varianten (`all`) oder nur die mit eigenem Preis oder eigener Staffel */
export async function groupPriceList(
  tx: Tx,
  groupId: string,
  options: { all?: boolean; limit?: number; offset?: number } = {},
): Promise<GroupPriceListRow[]> {
  const query = tx
    .select({
      variantId: variants.id,
      productId: variants.productId,
      sku: variants.sku,
      productTitle: products.title,
      optionValues: variants.optionValues,
      productOptions: products.options,
      taxRate: variants.taxRate,
      listPrice: variants.priceGross,
      priceGross: customerGroupPrices.priceGross,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(
      customerGroupPrices,
      and(eq(customerGroupPrices.variantId, variants.id), eq(customerGroupPrices.groupId, groupId)),
    )
    .where(
      and(
        isNull(products.box),
        options.all
          ? undefined
          : sql`(${customerGroupPrices.priceGross} is not null
              or exists (select 1 from variant_price_tiers t where t.variant_id = ${variants.id} and t.group_id = ${groupId})
              or exists (select 1 from product_price_tiers t where t.product_id = ${variants.productId} and t.group_id = ${groupId}))`,
      ),
    )
    .orderBy(asc(products.title), asc(products.id), asc(variants.position), asc(variants.id))
    .$dynamic();
  if (options.limit !== undefined) query.limit(options.limit).offset(options.offset ?? 0);
  const rows = await query;
  if (rows.length === 0) return [];
  const fixed = await tx
    .select()
    .from(variantPriceTiers)
    .where(eq(variantPriceTiers.groupId, groupId));
  const percent = await tx
    .select()
    .from(productPriceTiers)
    .where(eq(productPriceTiers.groupId, groupId));
  const tiers = new Map<string, ParsedTier[]>();
  const push = (key: string, tier: ParsedTier) => tiers.set(key, [...(tiers.get(key) ?? []), tier]);
  for (const t of fixed)
    push(t.variantId, { minQuantity: t.minQuantity, priceGross: t.priceGross });
  for (const t of percent) push(t.productId, { minQuantity: t.minQuantity, percent: t.percent });
  return rows.map(({ productId, optionValues, productOptions, ...r }) => ({
    ...r,
    label: variantLabel(optionValues, productOptions),
    tiers: [...(tiers.get(r.variantId) ?? []), ...(tiers.get(productId) ?? [])].sort(
      (a, b) => a.minQuantity - b.minQuantity,
    ),
  }));
}
