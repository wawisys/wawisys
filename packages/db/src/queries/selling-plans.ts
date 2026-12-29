import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { variantLabel } from "../catalog-rules.js";
import {
  categories,
  products,
  sellingPlanAssignments,
  sellingPlans,
  subscriptionSettings,
  variants,
} from "../schema/index.js";
import {
  CUSTOMER_ACTION_KEYS,
  DEFAULT_CANCEL_REASONS,
  MAX_CANCEL_REASONS,
  OTHER_REASON,
  offerIssue,
  type CancelReason,
  type CustomerAction,
  type PlanTerms,
} from "../subscription-rules.js";

/* Abo-Pläne und Einstellungen → Abos (Sprint S1). Alle Funktionen erwarten withTenant. */

export const OUT_OF_STOCK = ["skip", "wait"] as const;
export type OutOfStock = (typeof OUT_OF_STOCK)[number];
export const AFTER_FAILURE = ["pause", "cancel"] as const;
export type AfterFailure = (typeof AFTER_FAILURE)[number];
export const MAX_RETRIES = 5;

export interface SubscriptionSettings {
  enabled: boolean;
  invoiceMode: boolean;
  customerActions: CustomerAction[];
  /** Erinnerung (SEPA-Vorabankündigung) so viele Tage vor der Verlängerung, 0 = keine */
  reminderDays: number;
  /** Fehlt Bestand: Lieferung überspringen oder täglich erneut versuchen (höchstens 7 Tage) */
  outOfStock: OutOfStock;
  /** Abgelehnte Abbuchung: neue Versuche so viele Tage nach dem Termin, aufsteigend, höchstens 5 */
  retryDays: number[];
  /** Nach dem letzten Fehlversuch: pausieren oder beenden */
  afterFailure: AfterFailure;
  /** Rechnungsmodus: Zahlungserinnerung so viele Tage nach der Rechnung, 0 = keine */
  invoiceReminderDays: number;
  /** Kundenportal: höchstens so viele Tage pausieren bzw. den Termin verschieben */
  maxPauseDays: number;
  maxRescheduleDays: number;
}

export const DEFAULT_SUBSCRIPTION_SETTINGS: SubscriptionSettings = {
  enabled: false,
  invoiceMode: false,
  customerActions: [
    "pause",
    "skip",
    "reschedule",
    "changeInterval",
    "changeQuantity",
    "changeAddress",
  ],
  reminderDays: 3,
  outOfStock: "skip",
  retryDays: [1, 3, 7],
  afterFailure: "pause",
  invoiceReminderDays: 7,
  maxPauseDays: 90,
  maxRescheduleDays: 28,
};

export async function getSubscriptionSettings(tx: Tx): Promise<SubscriptionSettings> {
  const [row] = await tx.select().from(subscriptionSettings).limit(1);
  if (!row) return { ...DEFAULT_SUBSCRIPTION_SETTINGS };
  return {
    enabled: row.enabled,
    invoiceMode: row.invoiceMode,
    customerActions: row.customerActions.filter((a) => CUSTOMER_ACTION_KEYS.includes(a)),
    reminderDays: row.reminderDays,
    outOfStock: row.outOfStock === "wait" ? "wait" : "skip",
    retryDays: row.retryDays,
    afterFailure: row.afterFailure === "cancel" ? "cancel" : "pause",
    invoiceReminderDays: row.invoiceReminderDays,
    maxPauseDays: row.maxPauseDays,
    maxRescheduleDays: row.maxRescheduleDays,
  };
}

export async function saveSubscriptionSettings(
  tx: Tx,
  tenantId: string,
  input: SubscriptionSettings,
): Promise<void> {
  const values = {
    enabled: input.enabled,
    invoiceMode: input.invoiceMode,
    customerActions: input.customerActions.filter((a) => CUSTOMER_ACTION_KEYS.includes(a)),
    reminderDays: input.reminderDays,
    outOfStock: input.outOfStock,
    retryDays: input.retryDays.slice(0, MAX_RETRIES),
    afterFailure: input.afterFailure,
    invoiceReminderDays: input.invoiceReminderDays,
    maxPauseDays: input.maxPauseDays,
    maxRescheduleDays: input.maxRescheduleDays,
  };
  await tx
    .insert(subscriptionSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({ target: subscriptionSettings.tenantId, set: values });
}

/** Kündigungsgründe mit Rückhalteangebot (S6), ohne „Anderer Grund“ */
export async function getCancelReasons(tx: Tx): Promise<CancelReason[]> {
  const [row] = await tx
    .select({ reasons: subscriptionSettings.cancelReasons })
    .from(subscriptionSettings)
    .limit(1);
  return row ? row.reasons : DEFAULT_CANCEL_REASONS;
}

export async function saveCancelReasons(
  tx: Tx,
  tenantId: string,
  reasons: CancelReason[],
): Promise<void> {
  const clean = reasons
    .filter((r) => r.id !== OTHER_REASON.id && r.label.trim() !== "")
    .slice(0, MAX_CANCEL_REASONS)
    .map((r) => {
      if (r.offer && offerIssue(r.offer)) throw new Error(offerIssue(r.offer)!);
      return { id: r.id, label: r.label.trim().slice(0, 80), offer: r.offer };
    });
  await tx
    .insert(subscriptionSettings)
    .values({ tenantId, cancelReasons: clean })
    .onConflictDoUpdate({ target: subscriptionSettings.tenantId, set: { cancelReasons: clean } });
}

export type SellingPlanInput = Omit<PlanTerms, "name"> & { name: string; active: boolean };
export type SellingPlan = typeof sellingPlans.$inferSelect;

export interface SellingPlanSummary extends SellingPlan {
  /** Anzahl zugeordneter Artikel, Varianten und Kategorien */
  assignments: number;
}

export async function listSellingPlans(tx: Tx): Promise<SellingPlanSummary[]> {
  const rows = await tx
    .select({
      plan: sellingPlans,
      // Spalten ausdrücklich mit Tabelle, sonst greift im Unterselect „id“ der inneren Tabelle
      assignments: sql<number>`(select count(*)::int from selling_plan_assignments a
        where a.selling_plan_id = selling_plans.id)`,
    })
    .from(sellingPlans)
    .orderBy(asc(sellingPlans.position), asc(sellingPlans.createdAt));
  return rows.map((r) => ({ ...r.plan, assignments: r.assignments }));
}

export async function getSellingPlan(tx: Tx, id: string): Promise<SellingPlan | null> {
  const [row] = await tx.select().from(sellingPlans).where(eq(sellingPlans.id, id));
  return row ?? null;
}

/** Geschenk: Artikel muss es in der Firma geben; Titel als Momentaufnahme dazu */
async function resolveGift(tx: Tx, input: SellingPlanInput): Promise<SellingPlanInput> {
  if (!input.gift) return { ...input, gift: null };
  const [row] = await tx
    .select({ title: products.title, options: products.options, values: variants.optionValues })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(variants.id, input.gift.variantId));
  if (!row) throw new PlanError("Den Geschenk-Artikel gibt es nicht mehr.");
  const label = variantLabel(row.values, row.options);
  return {
    ...input,
    gift: { ...input.gift, title: label ? `${row.title} – ${label}` : row.title },
  };
}

export class PlanError extends Error {}

/** Auswahl „Geschenk“ im Plan-Formular: Varianten aktiver Artikel */
export async function giftOptions(tx: Tx): Promise<{ variantId: string; label: string }[]> {
  const rows = await tx
    .select({
      variantId: variants.id,
      title: products.title,
      options: products.options,
      values: variants.optionValues,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(products.active, true))
    .orderBy(asc(products.title), asc(variants.position))
    .limit(1000);
  return rows.map((r) => {
    const label = variantLabel(r.values, r.options);
    return { variantId: r.variantId, label: label ? `${r.title} – ${label}` : r.title };
  });
}

export interface VariantChoice {
  id: string;
  /** Optionen der Variante, sonst die SKU */
  label: string;
}

/**
 * Varianten je Artikel für „Nur bestimmte Varianten“ im Plan-Formular – nur Artikel mit mehr als
 * einer Variante.
 */
export async function planVariantChoices(tx: Tx): Promise<Map<string, VariantChoice[]>> {
  const rows = await tx
    .select({
      id: variants.id,
      productId: variants.productId,
      sku: variants.sku,
      options: products.options,
      values: variants.optionValues,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .orderBy(asc(variants.productId), asc(variants.position))
    .limit(10000);
  const byProduct = new Map<string, VariantChoice[]>();
  for (const r of rows) {
    const list = byProduct.get(r.productId) ?? [];
    list.push({ id: r.id, label: variantLabel(r.values, r.options) || r.sku });
    byProduct.set(r.productId, list);
  }
  for (const [productId, list] of byProduct) if (list.length < 2) byProduct.delete(productId);
  return byProduct;
}

export async function createSellingPlan(
  tx: Tx,
  tenantId: string,
  input: SellingPlanInput,
): Promise<string> {
  const [max] = await tx
    .select({ n: sql<number | null>`max(${sellingPlans.position})` })
    .from(sellingPlans);
  const [row] = await tx
    .insert(sellingPlans)
    .values({ tenantId, ...(await resolveGift(tx, input)), position: (max?.n ?? -1) + 1 })
    .returning({ id: sellingPlans.id });
  return row!.id;
}

export async function updateSellingPlan(
  tx: Tx,
  id: string,
  input: SellingPlanInput,
): Promise<boolean> {
  const rows = await tx
    .update(sellingPlans)
    .set(await resolveGift(tx, input))
    .where(eq(sellingPlans.id, id))
    .returning({ id: sellingPlans.id });
  return rows.length > 0;
}

/** Löscht den Plan; bestehende Abos behalten ihre Bedingungen (Migration 0047). */
export async function deleteSellingPlan(tx: Tx, id: string): Promise<void> {
  await tx.delete(sellingPlans).where(eq(sellingPlans.id, id));
}

/** Plan als Momentaufnahme für ein neues Kundenabo. */
export function planTerms(plan: SellingPlan): PlanTerms {
  return {
    name: plan.name,
    intervalUnit: plan.intervalUnit,
    intervalCount: plan.intervalCount,
    discount: plan.discount,
    discountSteps: plan.discountSteps,
    minDeliveries: plan.minDeliveries,
    maxDeliveries: plan.maxDeliveries,
    setupFee: plan.setupFee,
    minOrderValue: plan.minOrderValue,
    shipping: plan.shipping,
    multiDiscount: plan.multiDiscount,
    gift: plan.gift,
    trial: plan.trial,
    fixed: plan.fixed,
    prepaid: plan.prepaid,
    membership: plan.membership,
  };
}

export interface PlanAssignmentTarget {
  kind: "product" | "variant" | "category";
  id: string;
  /** Artikel- bzw. Kategoriename, bei Varianten „Artikel – SKU“ */
  label: string;
  /** Nur bei Artikeln: kein Einmalkauf */
  subscriptionOnly?: boolean;
}

export async function listPlanAssignments(tx: Tx, planId: string): Promise<PlanAssignmentTarget[]> {
  const rows = await tx
    .select({
      productId: sellingPlanAssignments.productId,
      variantId: sellingPlanAssignments.variantId,
      categoryId: sellingPlanAssignments.categoryId,
      productTitle: products.title,
      subscriptionOnly: products.subscriptionOnly,
      categoryName: categories.name,
      variantSku: variants.sku,
      variantProduct: sql<string | null>`(select p.title from products p
        where p.id = variants.product_id)`,
    })
    .from(sellingPlanAssignments)
    .leftJoin(products, eq(products.id, sellingPlanAssignments.productId))
    .leftJoin(categories, eq(categories.id, sellingPlanAssignments.categoryId))
    .leftJoin(variants, eq(variants.id, sellingPlanAssignments.variantId))
    .where(eq(sellingPlanAssignments.sellingPlanId, planId))
    .orderBy(asc(sellingPlanAssignments.createdAt));
  return rows.map((r): PlanAssignmentTarget => {
    if (r.productId)
      return {
        kind: "product",
        id: r.productId,
        label: r.productTitle ?? "",
        subscriptionOnly: r.subscriptionOnly ?? false,
      };
    if (r.categoryId) return { kind: "category", id: r.categoryId, label: r.categoryName ?? "" };
    return {
      kind: "variant",
      id: r.variantId!,
      label: `${r.variantProduct ?? ""} – ${r.variantSku ?? ""}`,
    };
  });
}

/**
 * Ersetzt die Zuordnungen eines Plans. Fremde IDs (anderer Tenant) scheitern an den
 * Fremdschlüsseln mit tenant_id.
 */
export async function setPlanAssignments(
  tx: Tx,
  tenantId: string,
  planId: string,
  targets: { productIds: string[]; variantIds: string[]; categoryIds: string[] },
): Promise<void> {
  await tx.delete(sellingPlanAssignments).where(eq(sellingPlanAssignments.sellingPlanId, planId));
  const productIds = [...new Set(targets.productIds)];
  // Gilt der Plan für den ganzen Artikel, sind einzelne Varianten davon überflüssig
  let variantIds = [...new Set(targets.variantIds)];
  if (variantIds.length > 0 && productIds.length > 0) {
    const covered = await tx
      .select({ id: variants.id })
      .from(variants)
      .where(and(inArray(variants.id, variantIds), inArray(variants.productId, productIds)));
    const skip = new Set(covered.map((v) => v.id));
    variantIds = variantIds.filter((id) => !skip.has(id));
  }
  const rows = [
    ...productIds.map((productId) => ({ productId })),
    ...variantIds.map((variantId) => ({ variantId })),
    ...[...new Set(targets.categoryIds)].map((categoryId) => ({ categoryId })),
  ].map((target) => ({ tenantId, sellingPlanId: planId, ...target }));
  if (rows.length > 0) await tx.insert(sellingPlanAssignments).values(rows);
}

export async function setProductSubscriptionOnly(
  tx: Tx,
  productId: string,
  subscriptionOnly: boolean,
): Promise<void> {
  await tx.update(products).set({ subscriptionOnly }).where(eq(products.id, productId));
}

export interface ProductPlan {
  plan: SellingPlan;
  /** Varianten, für die der Plan gilt; null = alle Varianten des Artikels */
  variantIds: string[] | null;
}

/**
 * Aktive Pläne, die für einen Artikel gelten – direkt, über seine Kategorie oder einzelne
 * Varianten (für das Shop-Widget in S2). Reihenfolge wie im Admin.
 */
export async function plansForProduct(tx: Tx, productId: string): Promise<ProductPlan[]> {
  const [product] = await tx
    .select({ categoryId: products.categoryId })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) return [];
  const variantIds = (
    await tx.select({ id: variants.id }).from(variants).where(eq(variants.productId, productId))
  ).map((v) => v.id);
  const matches = [eq(sellingPlanAssignments.productId, productId)];
  if (product.categoryId) matches.push(eq(sellingPlanAssignments.categoryId, product.categoryId));
  if (variantIds.length > 0) matches.push(inArray(sellingPlanAssignments.variantId, variantIds));
  const rows = await tx
    .select({ plan: sellingPlans, variantId: sellingPlanAssignments.variantId })
    .from(sellingPlanAssignments)
    .innerJoin(sellingPlans, eq(sellingPlans.id, sellingPlanAssignments.sellingPlanId))
    .where(and(eq(sellingPlans.active, true), or(...matches)))
    .orderBy(asc(sellingPlans.position), asc(sellingPlans.createdAt));
  const byPlan = new Map<string, ProductPlan>();
  for (const row of rows) {
    const entry = byPlan.get(row.plan.id) ?? { plan: row.plan, variantIds: [] };
    if (row.variantId === null) entry.variantIds = null;
    else if (entry.variantIds !== null) entry.variantIds.push(row.variantId);
    byPlan.set(row.plan.id, entry);
  }
  return [...byPlan.values()];
}

/**
 * Gilt der aktive Plan für diese Variante – direkt, über ihren Artikel oder dessen Kategorie?
 * Für Warenkorb und Kasse (Sprint S2); Abos müssen dafür eingeschaltet sein.
 */
export async function planCoversVariant(
  tx: Tx,
  planId: string,
  variantId: string,
): Promise<boolean> {
  if (!(await getSubscriptionSettings(tx)).enabled) return false;
  const [row] = await tx
    .select({ id: sellingPlanAssignments.id })
    .from(sellingPlanAssignments)
    .innerJoin(sellingPlans, eq(sellingPlans.id, sellingPlanAssignments.sellingPlanId))
    .innerJoin(variants, eq(variants.id, variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(sellingPlanAssignments.sellingPlanId, planId),
        eq(sellingPlans.active, true),
        or(
          eq(sellingPlanAssignments.variantId, variants.id),
          eq(sellingPlanAssignments.productId, products.id),
          eq(sellingPlanAssignments.categoryId, products.categoryId),
        ),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Pläne, die für eine Variante wählbar sind (Intervall im Warenkorb ändern); leer, wenn Abos aus
 * sind. Reihenfolge wie im Admin.
 */
export async function plansForVariant(tx: Tx, variantId: string): Promise<SellingPlan[]> {
  if (!(await getSubscriptionSettings(tx)).enabled) return [];
  const [variant] = await tx
    .select({ productId: variants.productId })
    .from(variants)
    .where(eq(variants.id, variantId));
  if (!variant) return [];
  return (await plansForProduct(tx, variant.productId))
    .filter((p) => p.variantIds === null || p.variantIds.includes(variantId))
    .map((p) => p.plan);
}
