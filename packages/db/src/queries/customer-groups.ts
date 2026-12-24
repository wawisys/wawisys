import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import { groupProblem, type PriceGroup } from "../group-price-rules.js";
import {
  customerGroupPrices,
  customerGroups,
  customers,
  products,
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
  // Nie teurer als der Listenpreis – wie oneTimePrice
  const unit = sql`least(${variants.priceGross}, coalesce(gp.price_gross, ${variants.priceGross} - round(${variants.priceGross} * ${group.percent} / 100.0)))`;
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
