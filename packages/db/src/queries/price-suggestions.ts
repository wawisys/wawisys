import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel, type OptionValues, type ProductOption } from "../catalog-rules.js";
import {
  DEFAULT_PRICE_RULE,
  PRICE_UNDO_DAYS,
  priceRuleProblem,
  priceSuggestion,
  type PriceRuleValues,
  type PriceSkip,
} from "../price-rules.js";
import { SALES_WINDOW_DAYS, salesWindowDays } from "../reorder-rules.js";
import {
  categories,
  priceChanges,
  priceHistory,
  priceRules,
  products,
  stockLevels,
  supplierItems,
  suppliers,
  variants,
} from "../schema/index.js";
import { activeOffers } from "./offers.js";
import { lowestPrices } from "./prices.js";
import { salesByVariant } from "./purchasing.js";

/*
 * Preisvorschläge (KI Automat Sprint 8): Regeln laden und speichern, Vorschläge rechnen (nicht
 * gespeichert, wie der Bestellvorschlag), freigeben und rückgängig machen. Alle Funktionen
 * erwarten withTenant. Die Rechnung steht in price-rules.ts.
 */

export class PriceError extends Error {}

const DAY = 86_400_000;

const RULE_COLUMNS = {
  minMarginPercent: priceRules.minMarginPercent,
  stepPercent: priceRules.stepPercent,
  minGapDays: priceRules.minGapDays,
  lowerCoverageDays: priceRules.lowerCoverageDays,
  idleDays: priceRules.idleDays,
  raiseBufferDays: priceRules.raiseBufferDays,
  raiseMinSales: priceRules.raiseMinSales,
};

export interface PriceRuleSet {
  standard: PriceRuleValues;
  /** Abweichende Regeln je Kategorie */
  categories: { categoryId: string; name: string; values: PriceRuleValues }[];
}

export async function getPriceRules(tx: Tx): Promise<PriceRuleSet> {
  const rows = await tx
    .select({ categoryId: priceRules.categoryId, name: categories.name, ...RULE_COLUMNS })
    .from(priceRules)
    .leftJoin(categories, eq(categories.id, priceRules.categoryId))
    .orderBy(asc(categories.name));
  const pick = (r: (typeof rows)[number]): PriceRuleValues => ({
    minMarginPercent: r.minMarginPercent,
    stepPercent: r.stepPercent,
    minGapDays: r.minGapDays,
    lowerCoverageDays: r.lowerCoverageDays,
    idleDays: r.idleDays,
    raiseBufferDays: r.raiseBufferDays,
    raiseMinSales: r.raiseMinSales,
  });
  const standard = rows.find((r) => r.categoryId === null);
  return {
    standard: standard ? pick(standard) : DEFAULT_PRICE_RULE,
    categories: rows.flatMap((r) =>
      r.categoryId ? [{ categoryId: r.categoryId, name: r.name ?? "", values: pick(r) }] : [],
    ),
  };
}

/** Standard (categoryId null) oder Abweichung je Kategorie speichern */
export async function savePriceRule(
  tx: Tx,
  tenantId: string,
  categoryId: string | null,
  values: PriceRuleValues,
  userId: string | null = null,
): Promise<void> {
  const problem = priceRuleProblem(values);
  if (problem) throw new PriceError(problem);
  if (categoryId) {
    const [category] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, categoryId));
    if (!category) throw new PriceError("Kategorie nicht gefunden.");
  }
  await tx
    .insert(priceRules)
    .values({ tenantId, categoryId, ...values, updatedBy: userId })
    .onConflictDoUpdate({
      target: [priceRules.tenantId, priceRules.categoryId],
      set: { ...values, updatedBy: userId, updatedAt: new Date() },
    });
}

/** Abweichung einer Kategorie entfernen – danach gilt der Standard */
export async function deletePriceRule(tx: Tx, categoryId: string): Promise<void> {
  await tx.delete(priceRules).where(eq(priceRules.categoryId, categoryId));
}

export interface PriceSuggestion {
  variantId: string;
  productId: string;
  title: string;
  sku: string;
  category: string | null;
  priceGross: number;
  newPrice: number;
  direction: "lower" | "raise";
  why: string;
  marginOld: number | null;
  marginNew: number | null;
  onHand: number;
  /** Niedrigster Preis der letzten 30 Tage; null = kein Verlauf */
  lowest30: number | null;
  steps: string[];
}

export interface PriceSuggestionList {
  suggestions: PriceSuggestion[];
  /** Ausgelassen je Grund (ohne „none“) */
  skipped: Record<Exclude<PriceSkip, "none">, number>;
}

/**
 * Vorschläge für alle aktiven, versendeten Artikel mit Bestand (keine Sets, keine Abo-Boxen):
 * Abverkauf wie im Bestellvorschlag (90 Tage, ohne Abo und MHD-Angebot), EK und Lieferzeit vom
 * Hauptlieferanten, Mindestabstand aus dem Preisverlauf (die erste Zeile ist keine Änderung).
 */
export async function priceSuggestions(tx: Tx, now = new Date()): Promise<PriceSuggestionList> {
  const rules = await getPriceRules(tx);
  const ruleOf = new Map(rules.categories.map((c) => [c.categoryId, c.values]));
  const rows = await tx
    .select({
      variantId: variants.id,
      productId: products.id,
      productTitle: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      priceGross: variants.priceGross,
      taxRate: variants.taxRate,
      categoryId: products.categoryId,
      /** Restbestand für den KI Automat: Preis sinkt dort, keine Vorschläge (wie bei MHD-Angebot) */
      remnant: products.remnant,
      category: categories.name,
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        eq(products.active, true),
        eq(products.isSet, false),
        isNull(products.box),
        eq(products.delivery, "ship"),
      ),
    )
    .orderBy(asc(products.title), asc(variants.position));
  const skipped = { no_cost: 0, offer: 0, gap: 0 };
  if (rows.length === 0) return { suggestions: [], skipped };
  const ids = rows.map((r) => r.variantId);
  const sales = await salesByVariant(tx, new Date(now.getTime() - SALES_WINDOW_DAYS * DAY));
  const items = await tx
    .select({
      variantId: supplierItems.variantId,
      purchasePrice: supplierItems.purchasePrice,
      leadTimeDays: suppliers.leadTimeDays,
    })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(and(inArray(supplierItems.variantId, ids), eq(suppliers.active, true)))
    .orderBy(desc(supplierItems.preferred), asc(suppliers.name));
  const itemOf = new Map<string, (typeof items)[number]>();
  for (const item of items) if (!itemOf.has(item.variantId)) itemOf.set(item.variantId, item);
  const changes = await tx
    .select({
      variantId: priceHistory.variantId,
      count: sql<number>`count(*)::int`,
      last: sql<Date>`max(${priceHistory.validFrom})`,
    })
    .from(priceHistory)
    .where(inArray(priceHistory.variantId, ids))
    .groupBy(priceHistory.variantId);
  const lastChange = new Map(
    changes.flatMap((c) => (Number(c.count) > 1 ? [[c.variantId, new Date(c.last)] as const] : [])),
  );
  const offers = await activeOffers(tx, ids);
  const days = (from: Date | null | undefined) =>
    from ? Math.floor((now.getTime() - from.getTime()) / DAY) : null;
  const found: Omit<PriceSuggestion, "lowest30">[] = [];
  for (const r of rows) {
    const sale = sales.get(r.variantId);
    const item = itemOf.get(r.variantId);
    const verdict = priceSuggestion({
      priceGross: r.priceGross,
      taxRate: r.taxRate,
      purchasePrice: item?.purchasePrice ?? null,
      onHand: Number(r.onHand),
      sold: sale?.sold ?? 0,
      windowDays: salesWindowDays(sale?.first ?? null, now),
      daysSinceSale: days(sale?.lastSale),
      ageDays: days(sale?.first),
      leadTimeDays: item?.leadTimeDays ?? null,
      daysSinceChange: days(lastChange.get(r.variantId)),
      hasOffer: offers.has(r.variantId) || r.remnant,
      rule: (r.categoryId && ruleOf.get(r.categoryId)) || rules.standard,
    });
    if (verdict.kind === "skip") {
      if (verdict.reason !== "none") skipped[verdict.reason] += 1;
      continue;
    }
    found.push({
      variantId: r.variantId,
      productId: r.productId,
      title: variantTitle(r.productTitle, r.optionValues, r.options),
      sku: r.sku,
      category: r.category,
      priceGross: r.priceGross,
      newPrice: verdict.newPrice,
      direction: verdict.direction,
      why: verdict.why,
      marginOld: verdict.marginOld,
      marginNew: verdict.marginNew,
      onHand: Number(r.onHand),
      steps: verdict.steps,
    });
  }
  const lowest = await lowestPrices(
    tx,
    found.filter((f) => f.direction === "lower").map((f) => f.variantId),
    { at: now },
  );
  return {
    suggestions: found.map((f) => ({ ...f, lowest30: lowest.get(f.variantId) ?? null })),
    skipped,
  };
}

function variantTitle(title: string, values: OptionValues, options: ProductOption[]): string {
  const label = variantLabel(values, options);
  return label ? `${title} (${label})` : title;
}

/**
 * Freigabe (einzeln oder gesammelt): nur Vorschläge, die beim Neurechnen noch genauso gelten –
 * sonst Fehler, damit niemand einen veralteten Preis übernimmt. Der Trigger schreibt den
 * Preisverlauf. Gibt die Zahl der geänderten Preise zurück.
 */
export async function applyPriceSuggestions(
  tx: Tx,
  tenantId: string,
  picks: { variantId: string; newPrice: number }[],
  { userId = null, now = new Date() }: { userId?: string | null; now?: Date } = {},
): Promise<number> {
  if (picks.length === 0) throw new PriceError("Bitte mindestens einen Vorschlag wählen.");
  await tx
    .select({ id: variants.id })
    .from(variants)
    .where(
      inArray(
        variants.id,
        picks.map((p) => p.variantId),
      ),
    )
    .for("update");
  const { suggestions } = await priceSuggestions(tx, now);
  const current = new Map(suggestions.map((s) => [s.variantId, s]));
  for (const pick of picks) {
    const s = current.get(pick.variantId);
    if (!s || s.newPrice !== pick.newPrice)
      throw new PriceError("Ein Vorschlag hat sich inzwischen geändert – bitte neu laden.");
  }
  for (const pick of picks) {
    const s = current.get(pick.variantId)!;
    await tx
      .update(variants)
      .set({ priceGross: s.newPrice, updatedAt: now })
      .where(eq(variants.id, s.variantId));
    await tx.insert(priceChanges).values({
      tenantId,
      variantId: s.variantId,
      oldPrice: s.priceGross,
      newPrice: s.newPrice,
      direction: s.direction,
      steps: s.steps,
      approvedBy: userId,
      approvedAt: now,
    });
  }
  return picks.length;
}

export interface PriceChangeView {
  id: string;
  variantId: string;
  title: string;
  sku: string;
  oldPrice: number;
  newPrice: number;
  direction: "lower" | "raise";
  approvedAt: Date;
  approvedBy: string | null;
  undoneAt: Date | null;
  /** Rückgängig möglich: nicht älter als 30 Tage, Preis seitdem nicht anders geändert */
  undoable: boolean;
}

export async function recentPriceChanges(
  tx: Tx,
  { limit = 30, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<PriceChangeView[]> {
  const rows = await tx
    .select({
      id: priceChanges.id,
      variantId: priceChanges.variantId,
      productTitle: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      current: variants.priceGross,
      oldPrice: priceChanges.oldPrice,
      newPrice: priceChanges.newPrice,
      direction: priceChanges.direction,
      approvedAt: priceChanges.approvedAt,
      approvedBy: priceChanges.approvedBy,
      undoneAt: priceChanges.undoneAt,
      newer: sql<boolean>`exists (select 1 from ${priceChanges} p2 where p2.variant_id = ${priceChanges.variantId}
        and p2.approved_at > ${priceChanges.approvedAt})`,
    })
    .from(priceChanges)
    .innerJoin(variants, eq(variants.id, priceChanges.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .orderBy(desc(priceChanges.approvedAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    variantId: r.variantId,
    title: variantTitle(r.productTitle, r.optionValues, r.options),
    sku: r.sku,
    oldPrice: r.oldPrice,
    newPrice: r.newPrice,
    direction: r.direction,
    approvedAt: r.approvedAt,
    approvedBy: r.approvedBy,
    undoneAt: r.undoneAt,
    undoable:
      r.undoneAt === null &&
      !r.newer &&
      r.current === r.newPrice &&
      now.getTime() - r.approvedAt.getTime() <= PRICE_UNDO_DAYS * DAY,
  }));
}

/** Rückgängig mit einem Klick: alter Preis zurück, solange der Preis seitdem nicht anders ist */
export async function undoPriceChange(
  tx: Tx,
  id: string,
  { userId = null, now = new Date() }: { userId?: string | null; now?: Date } = {},
): Promise<void> {
  const [change] = await tx
    .select()
    .from(priceChanges)
    .where(eq(priceChanges.id, id))
    .for("update");
  if (!change) throw new PriceError("Preisänderung nicht gefunden.");
  if (change.undoneAt) throw new PriceError("Schon rückgängig gemacht.");
  if (now.getTime() - change.approvedAt.getTime() > PRICE_UNDO_DAYS * DAY)
    throw new PriceError(`Rückgängig geht nur ${PRICE_UNDO_DAYS} Tage lang.`);
  const [variant] = await tx
    .select({ priceGross: variants.priceGross })
    .from(variants)
    .where(eq(variants.id, change.variantId))
    .for("update");
  if (!variant || variant.priceGross !== change.newPrice)
    throw new PriceError("Der Preis wurde seitdem geändert – bitte im Artikel anpassen.");
  await tx
    .update(variants)
    .set({ priceGross: change.oldPrice, updatedAt: now })
    .where(eq(variants.id, change.variantId));
  await tx
    .update(priceChanges)
    .set({ undoneAt: now, undoneBy: userId })
    .where(eq(priceChanges.id, id));
}
