import { salePriceSql } from "./sales.js";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import {
  fixedTierProblem,
  groupProblem,
  groupUnitPrice,
  nextTier,
  TIER_MAX_COUNT,
  tierProblem,
  tiersFor,
  type PriceGroup,
  type PriceTier,
} from "../group-price-rules.js";
import {
  customerGroupPrices,
  customerGroups,
  customers,
  productPriceTiers,
  products,
  variantPriceTiers,
  variants,
} from "../schema/index.js";

/*
 * B2B-Preise (Sprint C12): Kundengruppen verwalten, feste Preise je Variante, Kunden zuordnen und
 * die Gruppe der angemeldeten Adresse für Korb, Kasse und Anzeige laden. Alle Funktionen
 * erwarten withTenant.
 */

export class CustomerGroupError extends Error {}

export type CustomerGroup = typeof customerGroups.$inferSelect;

export interface CustomerGroupSummary extends CustomerGroup {
  customers: number;
  prices: number;
}

export async function listCustomerGroups(tx: Tx): Promise<CustomerGroupSummary[]> {
  return tx
    .select({
      id: customerGroups.id,
      tenantId: customerGroups.tenantId,
      name: customerGroups.name,
      percent: customerGroups.percent,
      showNet: customerGroups.showNet,
      createdAt: customerGroups.createdAt,
      updatedAt: customerGroups.updatedAt,
      customers: sql<number>`(select count(*)::int from ${customers} c where c.customer_group_id = "customer_groups"."id")`,
      prices: sql<number>`(select count(*)::int from ${customerGroupPrices} p where p.group_id = "customer_groups"."id")`,
    })
    .from(customerGroups)
    .orderBy(asc(customerGroups.name));
}

export async function getCustomerGroup(tx: Tx, id: string): Promise<CustomerGroup | null> {
  const [row] = await tx.select().from(customerGroups).where(eq(customerGroups.id, id));
  return row ?? null;
}

export interface GroupPriceRow {
  variantId: string;
  sku: string;
  productTitle: string;
  label: string;
  listPrice: number;
  taxRate: number;
  priceGross: number;
}

/** Feste Preise der Gruppe mit Artikel, Variante und Listenpreis */
export async function listGroupPrices(tx: Tx, groupId: string): Promise<GroupPriceRow[]> {
  const rows = await tx
    .select({
      variantId: variants.id,
      sku: variants.sku,
      productTitle: products.title,
      optionValues: variants.optionValues,
      productOptions: products.options,
      listPrice: variants.priceGross,
      taxRate: variants.taxRate,
      priceGross: customerGroupPrices.priceGross,
    })
    .from(customerGroupPrices)
    .innerJoin(variants, eq(variants.id, customerGroupPrices.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(customerGroupPrices.groupId, groupId))
    .orderBy(asc(products.title), asc(variants.sku));
  return rows.map(({ optionValues, productOptions, ...r }) => ({
    ...r,
    label: variantLabel(optionValues, productOptions),
  }));
}

export interface CustomerGroupInput {
  name: string;
  percent: number;
  showNet: boolean;
}

/** Anlegen (ohne `id`) oder ändern. Wirft CustomerGroupError. */
export async function saveCustomerGroup(
  tx: Tx,
  tenantId: string,
  input: CustomerGroupInput,
  id?: string,
): Promise<string> {
  const problem = groupProblem(input);
  if (problem) throw new CustomerGroupError(problem);
  const name = input.name.trim();
  const [clash] = await tx
    .select({ id: customerGroups.id })
    .from(customerGroups)
    .where(sql`lower(${customerGroups.name}) = ${name.toLowerCase()}`);
  if (clash && clash.id !== id)
    throw new CustomerGroupError(`Eine Gruppe „${name}“ gibt es schon.`);
  const values = { name, percent: input.percent, showNet: input.showNet };
  if (id) {
    const [row] = await tx
      .update(customerGroups)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(customerGroups.id, id))
      .returning({ id: customerGroups.id });
    if (!row) throw new CustomerGroupError("Gruppe nicht gefunden.");
    return row.id;
  }
  const [row] = await tx
    .insert(customerGroups)
    .values({ tenantId, ...values })
    .returning({ id: customerGroups.id });
  return row!.id;
}

/** Gruppe löschen: ihre Kunden zahlen danach wieder die normalen Preise */
export async function deleteCustomerGroup(tx: Tx, id: string): Promise<void> {
  await tx
    .update(customers)
    .set({ customerGroupId: null, updatedAt: new Date() })
    .where(eq(customers.customerGroupId, id));
  await tx.delete(customerGroups).where(eq(customerGroups.id, id));
}

/** Festen Preis per Artikelnummer setzen (brutto, Cent). Wirft CustomerGroupError. */
export async function setGroupPrice(
  tx: Tx,
  tenantId: string,
  groupId: string,
  sku: string,
  priceGross: number,
): Promise<void> {
  if (!Number.isInteger(priceGross) || priceGross < 0 || priceGross > 100_000_000)
    throw new CustomerGroupError("Bitte gib einen gültigen Preis an.");
  const [variant] = await tx
    .select({ id: variants.id })
    .from(variants)
    .where(eq(variants.sku, sku.trim()));
  if (!variant) throw new CustomerGroupError(`Keine Variante mit der Artikelnummer „${sku}“.`);
  await tx
    .insert(customerGroupPrices)
    .values({ tenantId, groupId, variantId: variant.id, priceGross })
    .onConflictDoUpdate({
      target: [customerGroupPrices.groupId, customerGroupPrices.variantId],
      set: { priceGross, updatedAt: new Date() },
    });
}

export async function removeGroupPrice(tx: Tx, groupId: string, variantId: string): Promise<void> {
  await tx
    .delete(customerGroupPrices)
    .where(
      and(eq(customerGroupPrices.groupId, groupId), eq(customerGroupPrices.variantId, variantId)),
    );
}

/** Kunden einer Gruppe zuordnen; null = keine Gruppe */
export async function setCustomerGroup(
  tx: Tx,
  customerId: string,
  groupId: string | null,
): Promise<boolean> {
  const rows = await tx
    .update(customers)
    .set({ customerGroupId: groupId, updatedAt: new Date() })
    .where(eq(customers.id, customerId))
    .returning({ id: customers.id });
  return rows.length > 0;
}

/**
 * Gruppe der Adresse mit allen festen Preisen – für Korb, Kasse und Anzeige. null = keine
 * Gruppe. Nur für bestätigte Adressen aufrufen (angemeldet, C11).
 */
export async function priceGroupOf(tx: Tx, email: string): Promise<PriceGroup | null> {
  const [row] = await tx
    .select({
      id: customerGroups.id,
      name: customerGroups.name,
      percent: customerGroups.percent,
      showNet: customerGroups.showNet,
    })
    .from(customers)
    .innerJoin(customerGroups, eq(customerGroups.id, customers.customerGroupId))
    .where(eq(customers.email, email.trim().toLowerCase()));
  if (!row) return null;
  const prices = await tx
    .select({ variantId: customerGroupPrices.variantId, price: customerGroupPrices.priceGross })
    .from(customerGroupPrices)
    .where(eq(customerGroupPrices.groupId, row.id));
  return { ...row, prices: Object.fromEntries(prices.map((p) => [p.variantId, p.price])) };
}

/**
 * Preisspanne je Artikel für die Gruppe (Kacheln): fester Preis oder Rabatt je Variante, bei
 * `net` netto. Rundung wie `discounted` und `netPrice`.
 */
export async function groupPriceRanges(
  tx: Tx,
  group: Pick<PriceGroup, "id" | "percent" | "showNet">,
  productIds: string[],
): Promise<Map<string, { min: number; max: number }>> {
  if (productIds.length === 0) return new Map();
  // Nie teurer als der Listenpreis – wie oneTimePrice; ein befristeter Rabatt (M19) gilt, wenn er
  // niedriger ist
  const unit = sql`least(${variants.priceGross}, coalesce(gp.price_gross, ${variants.priceGross} - round(${variants.priceGross} * ${group.percent} / 100.0)), coalesce(${salePriceSql('"variants"')}, ${variants.priceGross}))`;
  const shown = group.showNet ? sql`round(${unit} * 100.0 / (100 + ${variants.taxRate}))` : unit;
  const rows = await tx
    .select({
      productId: variants.productId,
      min: sql<number>`min(${shown})::int`,
      max: sql<number>`max(${shown})::int`,
    })
    .from(variants)
    .leftJoin(
      sql`${customerGroupPrices} gp`,
      sql`gp.variant_id = ${variants.id} and gp.group_id = ${group.id}`,
    )
    .where(inArray(variants.productId, productIds))
    .groupBy(variants.productId);
  return new Map(rows.map((r) => [r.productId, { min: r.min, max: r.max }]));
}

/* Staffelpreise (Sprint C14) */

export interface PriceTierRow {
  id: string;
  minQuantity: number;
  percent: number;
  groupId: string | null;
  /** null = für alle Kunden */
  groupName: string | null;
}

/** Alle Stufen des Artikels: zuerst die für alle, dann je Gruppe, aufsteigend nach Menge */
export async function listPriceTiers(tx: Tx, productId: string): Promise<PriceTierRow[]> {
  return tx
    .select({
      id: productPriceTiers.id,
      groupId: productPriceTiers.groupId,
      groupName: customerGroups.name,
      minQuantity: productPriceTiers.minQuantity,
      percent: productPriceTiers.percent,
    })
    .from(productPriceTiers)
    .leftJoin(customerGroups, eq(customerGroups.id, productPriceTiers.groupId))
    .where(eq(productPriceTiers.productId, productId))
    .orderBy(sql`${customerGroups.name} asc nulls first`, asc(productPriceTiers.minQuantity));
}

/**
 * Stufe setzen; gibt es die Menge für die Gruppe schon, gilt der neue Rabatt. Wirft
 * CustomerGroupError.
 */
export async function setPriceTier(
  tx: Tx,
  tenantId: string,
  productId: string,
  input: { minQuantity: number; percent: number; groupId: string | null },
): Promise<void> {
  const problem = tierProblem(input);
  if (problem) throw new CustomerGroupError(problem);
  const [product] = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) throw new CustomerGroupError("Artikel nicht gefunden.");
  if (input.groupId && !(await getCustomerGroup(tx, input.groupId)))
    throw new CustomerGroupError("Gruppe nicht gefunden.");
  const sameGroup =
    input.groupId === null
      ? isNull(productPriceTiers.groupId)
      : eq(productPriceTiers.groupId, input.groupId);
  const existing = await tx
    .select({ minQuantity: productPriceTiers.minQuantity })
    .from(productPriceTiers)
    .where(and(eq(productPriceTiers.productId, productId), sameGroup));
  if (
    existing.length >= TIER_MAX_COUNT &&
    !existing.some((e) => e.minQuantity === input.minQuantity)
  )
    throw new CustomerGroupError(`Höchstens ${TIER_MAX_COUNT} Stufen je Artikel und Gruppe.`);
  await tx
    .insert(productPriceTiers)
    .values({
      tenantId,
      productId,
      groupId: input.groupId,
      minQuantity: input.minQuantity,
      percent: input.percent,
    })
    .onConflictDoUpdate({
      target: [
        productPriceTiers.productId,
        productPriceTiers.groupId,
        productPriceTiers.minQuantity,
      ],
      set: { percent: input.percent },
    });
}

export async function removePriceTier(tx: Tx, productId: string, id: string): Promise<boolean> {
  const rows = await tx
    .delete(productPriceTiers)
    .where(and(eq(productPriceTiers.id, id), eq(productPriceTiers.productId, productId)))
    .returning({ id: productPriceTiers.id });
  return rows.length > 0;
}

/* Feste Staffelpreise je Variante (Sprint C16) */

export interface FixedTierRow {
  id: string;
  variantId: string;
  groupId: string | null;
  /** null = für alle Kunden */
  groupName: string | null;
  /** Gruppe mit Nettopreisen: im Admin netto anzeigen */
  showNet: boolean;
  minQuantity: number;
  priceGross: number;
}

/** Feste Stufen aller Varianten des Artikels: zuerst die für alle, je Variante nach Menge */
export async function listFixedTiers(tx: Tx, productId: string): Promise<FixedTierRow[]> {
  const rows = await tx
    .select({
      id: variantPriceTiers.id,
      variantId: variantPriceTiers.variantId,
      groupId: variantPriceTiers.groupId,
      groupName: customerGroups.name,
      showNet: customerGroups.showNet,
      minQuantity: variantPriceTiers.minQuantity,
      priceGross: variantPriceTiers.priceGross,
    })
    .from(variantPriceTiers)
    .innerJoin(variants, eq(variants.id, variantPriceTiers.variantId))
    .leftJoin(customerGroups, eq(customerGroups.id, variantPriceTiers.groupId))
    .where(eq(variants.productId, productId))
    .orderBy(
      sql`${customerGroups.name} asc nulls first`,
      asc(variants.position),
      asc(variantPriceTiers.minQuantity),
    );
  return rows.map((r) => ({ ...r, showNet: r.showNet ?? false }));
}

/**
 * Festen Staffelpreis setzen (brutto, Cent); gibt es die Menge für Variante und Gruppe schon, gilt
 * der neue Preis. Wirft CustomerGroupError.
 */
export async function setFixedTier(
  tx: Tx,
  tenantId: string,
  input: { variantId: string; groupId: string | null; minQuantity: number; priceGross: number },
): Promise<void> {
  const [variant] = await tx
    .select({ listPrice: variants.priceGross })
    .from(variants)
    .where(eq(variants.id, input.variantId));
  if (!variant) throw new CustomerGroupError("Variante nicht gefunden.");
  const problem = fixedTierProblem(input, variant.listPrice);
  if (problem) throw new CustomerGroupError(problem);
  if (input.groupId && !(await getCustomerGroup(tx, input.groupId)))
    throw new CustomerGroupError("Gruppe nicht gefunden.");
  const existing = await tx
    .select({ minQuantity: variantPriceTiers.minQuantity })
    .from(variantPriceTiers)
    .where(
      and(
        eq(variantPriceTiers.variantId, input.variantId),
        input.groupId === null
          ? isNull(variantPriceTiers.groupId)
          : eq(variantPriceTiers.groupId, input.groupId),
      ),
    );
  if (
    existing.length >= TIER_MAX_COUNT &&
    !existing.some((e) => e.minQuantity === input.minQuantity)
  )
    throw new CustomerGroupError(`Höchstens ${TIER_MAX_COUNT} Stufen je Variante und Gruppe.`);
  await tx
    .insert(variantPriceTiers)
    .values({ tenantId, ...input })
    .onConflictDoUpdate({
      target: [
        variantPriceTiers.variantId,
        variantPriceTiers.groupId,
        variantPriceTiers.minQuantity,
      ],
      set: { priceGross: input.priceGross },
    });
}

export async function removeFixedTier(tx: Tx, productId: string, id: string): Promise<boolean> {
  const rows = await tx
    .delete(variantPriceTiers)
    .where(
      and(
        eq(variantPriceTiers.id, id),
        sql`${variantPriceTiers.variantId} in (select v.id from ${variants} v where v.product_id = ${productId})`,
      ),
    )
    .returning({ id: variantPriceTiers.id });
  return rows.length > 0;
}

/**
 * Stufen „für alle Kunden“ ersetzen (Import, REST-API). `percent` gilt für den Artikel, `fixed` je
 * Variante; fehlt etwas, bleibt es. Stufen für Gruppen bleiben immer. Wirft CustomerGroupError.
 */
export async function replacePublicTiers(
  tx: Tx,
  tenantId: string,
  productId: string,
  input: {
    percent?: { minQuantity: number; percent: number }[] | undefined;
    fixed?: Map<string, { minQuantity: number; priceGross: number }[]> | undefined;
  },
): Promise<void> {
  if (input.percent) {
    await tx
      .delete(productPriceTiers)
      .where(and(eq(productPriceTiers.productId, productId), isNull(productPriceTiers.groupId)));
    for (const t of input.percent)
      await setPriceTier(tx, tenantId, productId, { ...t, groupId: null });
  }
  for (const [variantId, tiers] of input.fixed ?? []) {
    await tx
      .delete(variantPriceTiers)
      .where(and(eq(variantPriceTiers.variantId, variantId), isNull(variantPriceTiers.groupId)));
    for (const t of tiers) await setFixedTier(tx, tenantId, { ...t, variantId, groupId: null });
  }
}

/** Stufen je Artikel für den Kunden (Gruppe oder null = ohne Gruppe) – für Korb und Anzeige */
export async function tiersForProducts(
  tx: Tx,
  productIds: string[],
  groupId: string | null,
): Promise<Map<string, PriceTier[]>> {
  const result = new Map<string, PriceTier[]>();
  if (productIds.length === 0) return result;
  const ids = [...new Set(productIds)];
  const percent = await tx
    .select({
      productId: productPriceTiers.productId,
      groupId: productPriceTiers.groupId,
      minQuantity: productPriceTiers.minQuantity,
      percent: productPriceTiers.percent,
    })
    .from(productPriceTiers)
    .where(
      and(
        inArray(productPriceTiers.productId, ids),
        groupId
          ? sql`(${productPriceTiers.groupId} is null or ${productPriceTiers.groupId} = ${groupId})`
          : isNull(productPriceTiers.groupId),
      ),
    );
  const fixed = await tx
    .select({
      productId: variants.productId,
      groupId: variantPriceTiers.groupId,
      minQuantity: variantPriceTiers.minQuantity,
      variantId: variantPriceTiers.variantId,
      priceGross: variantPriceTiers.priceGross,
    })
    .from(variantPriceTiers)
    .innerJoin(variants, eq(variants.id, variantPriceTiers.variantId))
    .where(
      and(
        inArray(variants.productId, ids),
        groupId
          ? sql`(${variantPriceTiers.groupId} is null or ${variantPriceTiers.groupId} = ${groupId})`
          : isNull(variantPriceTiers.groupId),
      ),
    );
  const byProduct = new Map<string, Parameters<typeof tiersFor>[0]>();
  for (const { productId, ...row } of [...percent, ...fixed])
    byProduct.set(productId, [...(byProduct.get(productId) ?? []), row]);
  for (const [productId, list] of byProduct) {
    const tiers = tiersFor(list, groupId);
    if (tiers.length > 0) result.set(productId, tiers);
  }
  return result;
}

/**
 * Hinweis auf den Kacheln (Sprint C16): ab wie vielen Stück es günstiger wird, als der Artikel
 * diesen Kunden heute kostet. Artikel ohne eine solche Stufe fehlen im Ergebnis.
 */
export async function tierHints(
  tx: Tx,
  productIds: string[],
  group: Pick<PriceGroup, "id" | "percent" | "prices"> | null,
): Promise<Map<string, number>> {
  const hints = new Map<string, number>();
  const tiers = await tiersForProducts(tx, productIds, group?.id ?? null);
  if (tiers.size === 0) return hints;
  const rows = await tx
    .select({
      id: variants.id,
      productId: variants.productId,
      listPrice: variants.priceGross,
      salePrice: salePriceSql('"variants"'),
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        inArray(variants.productId, [...tiers.keys()]),
        // Staffeln gelten nur beim Einmalkauf
        eq(products.subscriptionOnly, false),
        isNull(products.box),
      ),
    );
  for (const v of rows) {
    const current = Math.min(
      v.listPrice,
      group ? groupUnitPrice(v.listPrice, v.id, group) : v.listPrice,
      v.salePrice ?? v.listPrice,
    );
    const next = nextTier(tiers.get(v.productId)!, 1, v.listPrice, v.id, current);
    if (!next) continue;
    const known = hints.get(v.productId);
    if (known === undefined || next.minQuantity < known) hints.set(v.productId, next.minQuantity);
  }
  return hints;
}
