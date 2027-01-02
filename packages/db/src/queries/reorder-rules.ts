import { and, asc, desc, eq, sql } from "drizzle-orm";
import { berlinParts } from "../automation-rules.js";
import { variantLabel } from "../catalog-rules.js";
import type { Executor, Tx } from "../client.js";
import { reorderTemplateProblem } from "../reorder-mail.js";
import {
  products,
  purchaseOrders,
  reorderRules,
  reorderSettings,
  stockLevels,
  supplierItems,
  suppliers,
  variants,
} from "../schema/index.js";
import { automationLogEntry, getAutomation } from "./automations.js";
import {
  createPurchaseOrder,
  getSupplier,
  lineValues,
  onOrderByVariant,
  PurchaseError,
  purchaseNumber,
} from "./purchasing.js";
import { setMinStock } from "./stock.js";

/*
 * KI Automat – Nachbestellen (Sprint M21). Einmal am Tag: Varianten am oder unter dem
 * Mindestbestand, für die nichts bestellt ist, kommen mit ihrer festen Menge in eine Bestellung –
 * je Lieferant, Adresse und Modus eine. Das Verschicken übernimmt die App (PDF und Mail). Alles
 * innerhalb von withTenant, Fehler mit deutscher Meldung als PurchaseError.
 */

export type ReorderMode = "approval" | "auto";
export const REORDER_MODE_LABELS: Record<ReorderMode, string> = {
  approval: "Erst freigeben",
  auto: "Sofort senden",
};
export type ReorderRule = typeof reorderRules.$inferSelect;
export type ReorderSettings = Omit<typeof reorderSettings.$inferSelect, "tenantId" | "updatedAt">;

const DEFAULTS: ReorderSettings = {
  enabled: false,
  hour: 7,
  mailSubject: "",
  mailBody: "",
  lastRunOn: null,
};

export async function reorderConfig(tx: Tx): Promise<ReorderSettings> {
  const [row] = await tx
    .select({
      enabled: reorderSettings.enabled,
      hour: reorderSettings.hour,
      mailSubject: reorderSettings.mailSubject,
      mailBody: reorderSettings.mailBody,
      lastRunOn: reorderSettings.lastRunOn,
    })
    .from(reorderSettings);
  return row ?? DEFAULTS;
}

/**
 * Ein-/Ausschalten und Uhrzeit. Ist die Uhrzeit heute schon vorbei, läuft die erste Prüfung
 * morgen – sonst gingen Bestellungen Minuten nach dem Speichern raus.
 */
export async function saveReorderConfig(
  tx: Tx,
  tenantId: string,
  input: { enabled: boolean; hour: number; userId: string },
  now = new Date(),
): Promise<void> {
  if (!Number.isInteger(input.hour) || input.hour < 0 || input.hour > 23)
    throw new PurchaseError("Uhrzeit: volle Stunde von 0 bis 23.");
  const before = await reorderConfig(tx);
  const today = berlinParts(now);
  const changed = before.enabled !== input.enabled || before.hour !== input.hour;
  const lastRunOn =
    changed && input.enabled && today.hour >= input.hour ? today.date : before.lastRunOn;
  const values = { enabled: input.enabled, hour: input.hour, lastRunOn };
  await tx
    .insert(reorderSettings)
    .values({ tenantId, ...values })
    .onConflictDoUpdate({
      target: reorderSettings.tenantId,
      set: { ...values, updatedAt: sql`now()` },
    });
  if (changed)
    await automationLogEntry(
      tx,
      tenantId,
      (await getAutomation(tx, tenantId)).id,
      input.enabled
        ? `Nachbestellen eingeschaltet – täglich um ${input.hour} Uhr`
        : "Nachbestellen ausgeschaltet",
      { userId: input.userId },
    );
}

/** Vorlage der Firma oder eines Lieferanten; leer = zurück zum Standard bzw. zur Firmenvorlage */
export async function saveReorderTemplate(
  tx: Tx,
  tenantId: string,
  input: { supplierId: string | null; subject: string; body: string },
): Promise<void> {
  const subject = input.subject.trim();
  const body = input.body.replace(/\r\n/g, "\n").trim();
  const problem = reorderTemplateProblem(subject, body);
  if (problem) throw new PurchaseError(problem);
  if (input.supplierId) {
    const rows = await tx
      .update(suppliers)
      .set({ orderMailSubject: subject, orderMailBody: body, updatedAt: new Date() })
      .where(eq(suppliers.id, input.supplierId))
      .returning({ id: suppliers.id });
    if (rows.length === 0) throw new PurchaseError("Lieferant nicht gefunden.");
    return;
  }
  await tx
    .insert(reorderSettings)
    .values({ tenantId, mailSubject: subject, mailBody: body })
    .onConflictDoUpdate({
      target: reorderSettings.tenantId,
      set: { mailSubject: subject, mailBody: body, updatedAt: sql`now()` },
    });
}

/** Was für einen Lieferanten gilt: eigener Betreff/Text, sonst der der Firma (leer = Standard) */
export function effectiveReorderTemplate(
  config: Pick<ReorderSettings, "mailSubject" | "mailBody">,
  supplier: { orderMailSubject: string; orderMailBody: string } | null,
): { subject: string; body: string } {
  return {
    subject: supplier?.orderMailSubject || config.mailSubject,
    body: supplier?.orderMailBody || config.mailBody,
  };
}

// ------------------------------------------------------------------ Regeln

export interface ReorderRuleView extends ReorderRule {
  title: string;
  sku: string;
  productActive: boolean;
  minStock: number | null;
  onHand: number;
  /** Offene Menge aus Entwürfen und Bestellungen */
  onOrder: number;
  supplierName: string;
  supplierActive: boolean;
  supplierEmail: string | null;
  /** Mindestmenge des Lieferanten; 1 = keine */
  minQuantity: number;
}

export async function listReorderRules(
  tx: Tx,
  filter: { variantId?: string; activeOnly?: boolean } = {},
): Promise<ReorderRuleView[]> {
  const rows = await tx
    .select({
      rule: reorderRules,
      productTitle: products.title,
      options: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      productActive: products.active,
      minStock: variants.minStock,
      onHand: sql<number>`coalesce(${stockLevels.onHand}, 0)`,
      supplierName: suppliers.name,
      supplierActive: suppliers.active,
      supplierEmail: suppliers.email,
      minQuantity: sql<number>`coalesce(${supplierItems.minQuantity}, 1)`,
    })
    .from(reorderRules)
    .innerJoin(variants, eq(variants.id, reorderRules.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .innerJoin(suppliers, eq(suppliers.id, reorderRules.supplierId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, reorderRules.variantId))
    .leftJoin(
      supplierItems,
      and(
        eq(supplierItems.variantId, reorderRules.variantId),
        eq(supplierItems.supplierId, reorderRules.supplierId),
      ),
    )
    .where(
      and(
        filter.variantId ? eq(reorderRules.variantId, filter.variantId) : undefined,
        filter.activeOnly ? eq(reorderRules.active, true) : undefined,
      ),
    )
    .orderBy(asc(products.title), asc(variants.position));
  const onOrder = await onOrderByVariant(
    tx,
    rows.map((r) => r.rule.variantId),
  );
  return rows.map(({ rule, productTitle, options, optionValues, ...r }) => {
    const label = variantLabel(optionValues, options);
    return {
      ...rule,
      ...r,
      title: label ? `${productTitle} – ${label}` : productTitle,
      onHand: Number(r.onHand),
      minQuantity: Number(r.minQuantity),
      onOrder: onOrder.get(rule.variantId) ?? 0,
    };
  });
}

export interface ReorderRuleInput {
  variantId: string;
  supplierId: string;
  minStock: number;
  quantity: number;
  email: string | null;
  mode: ReorderMode;
  active: boolean;
}

/** Regel anlegen oder ändern; der Mindestbestand ist der des Artikels im Lager */
export async function saveReorderRule(
  tx: Tx,
  tenantId: string,
  input: ReorderRuleInput,
): Promise<{ notice: string | null }> {
  if (!Number.isInteger(input.minStock) || input.minStock < 0 || input.minStock > 1_000_000)
    throw new PurchaseError("Mindestbestand: ganze Zahl ab 0.");
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 1_000_000)
    throw new PurchaseError("Bestellmenge: ganze Zahl ab 1.");
  const supplier = await getSupplier(tx, input.supplierId);
  if (!supplier) throw new PurchaseError("Lieferant nicht gefunden.");
  if (!supplier.active) throw new PurchaseError("Der Lieferant ist deaktiviert.");
  const email = input.email?.trim().toLowerCase() || null;
  if (!email && !supplier.email)
    throw new PurchaseError(
      `Bei ${supplier.name} fehlt die E-Mail-Adresse. Trage sie hier oder beim Lieferanten ein.`,
    );
  // Wirft bei Sets, Vorproduziertem und Artikeln ohne Versand
  const { minQuantity } = await lineValues(tx, supplier.id, input.variantId);
  await setMinStock(tx, input.variantId, input.minStock);
  const values = {
    supplierId: supplier.id,
    quantity: input.quantity,
    email,
    mode: input.mode,
    active: input.active,
    lastError: null,
  };
  await tx
    .insert(reorderRules)
    .values({ tenantId, variantId: input.variantId, ...values })
    .onConflictDoUpdate({
      target: reorderRules.variantId,
      set: { ...values, updatedAt: sql`now()` },
    });
  return {
    notice:
      input.quantity < minQuantity
        ? `Achtung: ${supplier.name} nimmt erst ab ${minQuantity} Stück an.`
        : null,
  };
}

export async function deleteReorderRule(tx: Tx, id: string): Promise<void> {
  await tx.delete(reorderRules).where(eq(reorderRules.id, id));
}

/** Vom Automaten angelegte Entwürfe, die auf Freigabe warten */
export async function reorderDrafts(tx: Tx) {
  return tx
    .select({
      id: purchaseOrders.id,
      number: purchaseOrders.number,
      supplierName: suppliers.name,
      to: sql<string | null>`coalesce(${purchaseOrders.mailTo}, ${suppliers.email})`,
      sendError: purchaseOrders.sendError,
      createdAt: purchaseOrders.createdAt,
      lines: sql<
        string[]
      >`coalesce((select array_agg(l.quantity || ' × ' || l.title order by l.position)
        from purchase_order_lines l where l.purchase_order_id = ${purchaseOrders.id}), '{}')`,
    })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(and(eq(purchaseOrders.origin, "reorder"), eq(purchaseOrders.status, "draft")))
    .orderBy(desc(purchaseOrders.createdAt));
}

// ------------------------------------------------------------------ Prüfung

export interface ReorderRun {
  /** Neue Bestellungen (Entwürfe); `send` = gleich verschicken */
  orders: { id: string; number: number; supplierName: string; send: boolean }[];
  /** Was nicht ging, je Lieferant */
  problems: string[];
}

/**
 * Prüfung des Tages: null, wenn nichts zu tun ist (aus, angehalten, zu früh, heute schon
 * gelaufen). `force` = „Jetzt prüfen“, unabhängig von Uhrzeit und letztem Lauf. Die Zeile der
 * Einstellungen ist gesperrt, damit zwei Läufe nicht dasselbe bestellen.
 */
export async function runReorder(
  tx: Tx,
  tenantId: string,
  { now = new Date(), force = false }: { now?: Date; force?: boolean } = {},
): Promise<ReorderRun | null> {
  const [config] = await tx.select().from(reorderSettings).for("update");
  if (!config?.enabled) return null;
  const automation = await getAutomation(tx, tenantId);
  if (automation.pausedAt) return null;
  const today = berlinParts(now);
  if (!force) {
    if (today.hour < config.hour || (config.lastRunOn && config.lastRunOn >= today.date))
      return null;
    await tx
      .update(reorderSettings)
      .set({ lastRunOn: today.date })
      .where(eq(reorderSettings.tenantId, tenantId));
  }

  const due = (await listReorderRules(tx, { activeOnly: true })).filter(
    (r) => r.productActive && r.minStock !== null && r.onHand <= r.minStock && r.onOrder === 0,
  );
  const groups = new Map<string, ReorderRuleView[]>();
  for (const rule of due) {
    const key = [rule.supplierId, rule.email ?? "", rule.mode].join("|");
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  }
  const result: ReorderRun = { orders: [], problems: [] };
  for (const rules of groups.values()) {
    const { supplierId, supplierName, email, mode } = rules[0]!;
    try {
      // Eigener Speicherpunkt: ein Lieferant mit Fehler hält die anderen nicht auf
      const order = await tx.transaction((sp) =>
        createPurchaseOrder(sp as unknown as Tx, tenantId, {
          supplierId,
          lines: rules.map((r) => ({ variantId: r.variantId, quantity: r.quantity })),
          reorder: { mailTo: email },
        }),
      );
      result.orders.push({ ...order, supplierName, send: mode === "auto" });
      for (const r of rules)
        if (r.lastError)
          await tx.update(reorderRules).set({ lastError: null }).where(eq(reorderRules.id, r.id));
    } catch (error) {
      if (!(error instanceof PurchaseError)) throw error;
      result.problems.push(`${supplierName}: ${error.message}`);
      for (const r of rules)
        await tx
          .update(reorderRules)
          .set({ lastError: error.message })
          .where(eq(reorderRules.id, r.id));
    }
  }
  for (const o of result.orders)
    await automationLogEntry(
      tx,
      tenantId,
      automation.id,
      `Nachbestellen: ${purchaseNumber(o.number)} bei ${o.supplierName} angelegt${o.send ? "" : " – wartet auf Freigabe"}`,
    );
  for (const p of result.problems)
    await automationLogEntry(tx, tenantId, automation.id, `Nachbestellen nicht möglich – ${p}`);
  return result;
}

/** Ergebnis des automatischen Versands: Protokoll, bei einem Fehler auch an der Bestellung */
export async function recordReorderSend(
  tx: Tx,
  tenantId: string,
  order: { id: string; number: number },
  result: { to: string } | { error: string },
): Promise<void> {
  const failed = "error" in result;
  if (failed)
    await tx
      .update(purchaseOrders)
      .set({ sendError: result.error.slice(0, 300) })
      .where(eq(purchaseOrders.id, order.id));
  await automationLogEntry(
    tx,
    tenantId,
    (await getAutomation(tx, tenantId)).id,
    failed
      ? `Nachbestellen: ${purchaseNumber(order.number)} nicht verschickt – ${result.error}`
      : `Nachbestellen: ${purchaseNumber(order.number)} an ${result.to} geschickt`,
  );
}

/** Worker: Firmen mit eingeschaltetem, nicht angehaltenem Nachbestellen (SECURITY DEFINER) */
export async function reorderTenants(db: Executor): Promise<{ id: string; name: string }[]> {
  const rows = await db.execute<{ id: string; name: string }>(
    sql`select id, name from reorder_tenants()`,
  );
  return rows.map(({ id, name }) => ({ id, name }));
}
