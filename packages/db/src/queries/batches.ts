import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { addDays, berlinToday, EXPIRY_WARNING_DAYS, recallProblem } from "../batch-rules.js";
import type { ExpiryType, OptionValues, ProductOption } from "../catalog-rules.js";
import {
  batchRecalls,
  products,
  stockBatches,
  stockMovements,
  variants,
  warehouses,
  warehouseStock,
} from "../schema/catalog.js";
import type { Address } from "../schema/customers.js";
import { jobs } from "../schema/jobs.js";
import { orders } from "../schema/orders.js";
import { BatchError, batchFor, bookStock } from "./stock.js";

/*
 * Chargen und MHD (Phase M2): Übersicht, Rückverfolgung, Ausbuchen. Gebucht wird weiter über
 * bookStock (Verteilung nach MHD dort). Alle Funktionen außer refreshBatchExpiry erwarten
 * withTenant.
 */

export interface BatchRow {
  id: string;
  variantId: string;
  warehouseId: string;
  warehouseName: string;
  number: string;
  bestBefore: string | null;
  onHand: number;
  /** false = MHD vorbei oder gesperrt, zählt nicht im Shop */
  counted: boolean;
  /** Gesperrt seit (Rückruf, M3); null = frei */
  blockedAt: Date | null;
}

const batchColumns = {
  id: stockBatches.id,
  variantId: stockBatches.variantId,
  warehouseId: stockBatches.warehouseId,
  warehouseName: warehouses.name,
  number: stockBatches.number,
  bestBefore: stockBatches.bestBefore,
  onHand: stockBatches.onHand,
  counted: stockBatches.counted,
  blockedAt: stockBatches.blockedAt,
};

/** Chargenpflicht am Artikel ein- oder ausschalten; dazu „MHD im Shop zeigen“ (M3) */
export async function setBatchTracked(
  tx: Tx,
  productId: string,
  tracked: boolean,
  showBestBefore?: boolean,
  expiryType?: ExpiryType,
): Promise<void> {
  await tx
    .update(products)
    .set({
      batchTracked: tracked,
      ...(showBestBefore === undefined ? {} : { showBestBefore }),
      ...(expiryType === undefined ? {} : { expiryType }),
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
}

/** Chargen einer Variante; leere nur mit `withEmpty` (z. B. für die Rückverfolgung) */
export async function listBatches(
  tx: Tx,
  variantId: string,
  withEmpty = false,
): Promise<BatchRow[]> {
  const conditions = [eq(stockBatches.variantId, variantId)];
  if (!withEmpty) conditions.push(gt(stockBatches.onHand, 0));
  return tx
    .select(batchColumns)
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .where(and(...conditions))
    .orderBy(sql`${stockBatches.bestBefore} asc nulls last`, asc(stockBatches.createdAt));
}

/** Bestand ohne Charge je Lager (Lager-ID → Stück) – was vor der Chargenpflicht da war */
export async function unbatchedStock(tx: Tx, variantId: string): Promise<Map<string, number>> {
  const rows = await tx
    .select({
      warehouseId: warehouseStock.warehouseId,
      rest: sql<number>`("warehouse_stock"."on_hand" - coalesce((select sum(b.on_hand) from ${stockBatches} b
        where b.variant_id = "warehouse_stock"."variant_id" and b.warehouse_id = "warehouse_stock"."warehouse_id"), 0))::int`,
    })
    .from(warehouseStock)
    .where(eq(warehouseStock.variantId, variantId));
  return new Map(rows.filter((r) => r.rest > 0).map((r) => [r.warehouseId, r.rest]));
}

export interface ExpiringBatch extends BatchRow {
  productId: string;
  productTitle: string;
  productOptions: ProductOption[];
  optionValues: OptionValues;
  sku: string;
}

/** Chargen mit Bestand, deren MHD vorbei ist oder in `days` Tagen endet – früheste zuerst */
export async function listExpiringBatches(
  tx: Tx,
  days = EXPIRY_WARNING_DAYS,
  now = new Date(),
): Promise<ExpiringBatch[]> {
  const until = addDays(berlinToday(now), days);
  return tx
    .select({
      ...batchColumns,
      productId: products.id,
      productTitle: products.title,
      productOptions: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
    })
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .innerJoin(variants, eq(variants.id, stockBatches.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(and(gt(stockBatches.onHand, 0), lte(stockBatches.bestBefore, until)))
    .orderBy(asc(stockBatches.bestBefore), asc(products.title));
}

export async function countExpiringBatches(tx: Tx, now = new Date()): Promise<number> {
  const until = addDays(berlinToday(now), EXPIRY_WARNING_DAYS);
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(stockBatches)
    .where(and(gt(stockBatches.onHand, 0), lte(stockBatches.bestBefore, until)));
  return row?.n ?? 0;
}

export interface BatchDetail extends ExpiringBatch {
  productBatchTracked: boolean;
}

export async function getBatch(tx: Tx, id: string): Promise<BatchDetail | null> {
  const [row] = await tx
    .select({
      ...batchColumns,
      productId: products.id,
      productTitle: products.title,
      productOptions: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      productBatchTracked: products.batchTracked,
    })
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .innerJoin(variants, eq(variants.id, stockBatches.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(stockBatches.id, id));
  return row ?? null;
}

export interface RecallRow {
  orderId: string;
  number: number;
  createdAt: Date;
  shippedAt: Date | null;
  email: string;
  shippingAddress: Address;
  test: boolean;
  /** shop, ebay oder amazon */
  channel: string;
  /** Stück aus dieser Charge, abzüglich Storno und Rücksendung */
  quantity: number;
}

/**
 * Rückverfolgung: Bestellungen, die Ware aus dieser Charge bekommen haben (Verkauf minus Storno
 * und Rücksendung, auch aus Sets und Abo-Lieferungen) – neueste zuerst.
 */
export async function batchRecall(tx: Tx, batchId: string): Promise<RecallRow[]> {
  const quantity = sql<number>`(-sum(${stockMovements.quantity}))::int`;
  return tx
    .select({
      orderId: orders.id,
      number: orders.number,
      createdAt: orders.createdAt,
      shippedAt: orders.shippedAt,
      email: orders.email,
      shippingAddress: orders.shippingAddress,
      test: orders.test,
      channel: orders.channel,
      quantity,
    })
    .from(stockMovements)
    .innerJoin(orders, eq(orders.id, stockMovements.orderId))
    .where(
      and(
        eq(stockMovements.batchId, batchId),
        inArray(stockMovements.reason, ["sale", "cancellation", "return"]),
      ),
    )
    .groupBy(orders.id)
    .having(sql`sum(${stockMovements.quantity}) < 0`)
    .orderBy(desc(orders.createdAt));
}

/** Chargen je Bestellung und Variante (Packliste, Lieferschein) */
/** Charge einer Bestellposition; `useBy` = Verbrauchsdatum statt MHD (KI Automat Sprint 1) */
export interface OrderBatch {
  number: string;
  bestBefore: string | null;
  quantity: number;
  useBy?: true;
}

export async function orderBatches(tx: Tx, orderIds: string[]): Promise<Map<string, OrderBatch[]>> {
  const result = new Map<string, OrderBatch[]>();
  if (orderIds.length === 0) return result;
  const rows = await tx
    .select({
      orderId: stockMovements.orderId,
      variantId: stockMovements.variantId,
      number: stockBatches.number,
      bestBefore: stockBatches.bestBefore,
      quantity: sql<number>`(-sum(${stockMovements.quantity}))::int`,
      useBy: sql<boolean>`bool_or(${products.expiryType} = 'use_by')`,
    })
    .from(stockMovements)
    .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
    .innerJoin(variants, eq(variants.id, stockMovements.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        inArray(stockMovements.orderId, orderIds),
        inArray(stockMovements.reason, ["sale", "cancellation"]),
      ),
    )
    .groupBy(
      stockMovements.orderId,
      stockMovements.variantId,
      stockBatches.id,
      stockBatches.number,
      stockBatches.bestBefore,
    )
    .orderBy(sql`${stockBatches.bestBefore} asc nulls last`, asc(stockBatches.number));
  for (const r of rows) {
    if (r.quantity <= 0) continue;
    const key = `${r.orderId}:${r.variantId}`;
    const list = result.get(key) ?? [];
    list.push({
      number: r.number,
      bestBefore: r.bestBefore,
      quantity: r.quantity,
      ...(r.useBy ? { useBy: true as const } : {}),
    });
    result.set(key, list);
  }
  return result;
}

/** MHD korrigieren (Tippfehler im Wareneingang); der Shop-Bestand folgt sofort */
export async function setBatchBestBefore(
  tx: Tx,
  batchId: string,
  bestBefore: string | null,
): Promise<void> {
  const [batch] = await tx
    .select({
      variantId: stockBatches.variantId,
      warehouseId: stockBatches.warehouseId,
      number: stockBatches.number,
    })
    .from(stockBatches)
    .where(eq(stockBatches.id, batchId));
  if (!batch) throw new BatchError("Charge nicht gefunden.");
  await tx.update(stockBatches).set({ bestBefore }).where(eq(stockBatches.id, batchId));
  await tx.execute(sql`select refresh_batch_expiry()`);
}

/** Restbestand einer Charge als Schwund ausbuchen (z. B. MHD abgelaufen). Gibt die Menge zurück. */
export async function writeOffBatch(
  tx: Tx,
  tenantId: string,
  batchId: string,
  input: { note: string; userId?: string | null },
): Promise<number> {
  const [batch] = await tx
    .select({
      variantId: stockBatches.variantId,
      warehouseId: stockBatches.warehouseId,
      onHand: stockBatches.onHand,
    })
    .from(stockBatches)
    .where(eq(stockBatches.id, batchId));
  if (!batch) throw new BatchError("Charge nicht gefunden.");
  if (batch.onHand === 0) return 0;
  await bookStock(tx, tenantId, {
    variantId: batch.variantId,
    warehouseId: batch.warehouseId,
    batchId,
    quantity: -batch.onHand,
    reason: "shrinkage",
    note: input.note.slice(0, 200),
    userId: input.userId ?? null,
  });
  return batch.onHand;
}

/**
 * Abgelaufene Chargen aus dem Shop-Bestand nehmen (über alle Firmen, SECURITY DEFINER, Worker).
 * Gibt die Zahl geänderter Chargen zurück.
 */
export async function refreshBatchExpiry(db: Executor): Promise<number> {
  const result = await db.execute<{ refresh_batch_expiry: number }>(
    sql`select refresh_batch_expiry()`,
  );
  return Number(result[0]?.refresh_batch_expiry ?? 0);
}

/* Rückruf und MHD im Shop (Sprint M3) */

/** Charge sperren (Rückruf) oder freigeben; der Shop-Bestand folgt sofort */
export async function setBatchBlocked(tx: Tx, batchId: string, blocked: boolean): Promise<void> {
  const rows = await tx
    .update(stockBatches)
    .set({ blockedAt: blocked ? sql`coalesce(${stockBatches.blockedAt}, now())` : null })
    .where(eq(stockBatches.id, batchId))
    .returning({ id: stockBatches.id });
  if (rows.length === 0) throw new BatchError("Charge nicht gefunden.");
  await tx.execute(sql`select refresh_batch_expiry()`);
}

export interface RecallAudience {
  /** Je Adresse eine Bestellung (die neueste), nur Shop-Bestellungen ohne Test */
  mail: { orderId: string; email: string }[];
  /** eBay/Amazon: dort über den Marktplatz anschreiben */
  marketplace: RecallRow[];
}

export async function recallAudience(tx: Tx, batchId: string): Promise<RecallAudience> {
  const rows = await batchRecall(tx, batchId);
  const seen = new Set<string>();
  const mail: RecallAudience["mail"] = [];
  for (const r of rows) {
    if (r.test || r.channel !== "shop") continue;
    const email = r.email.trim().toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    mail.push({ orderId: r.orderId, email });
  }
  return { mail, marketplace: rows.filter((r) => !r.test && r.channel !== "shop") };
}

export const BATCH_RECALL_MAIL = "batch_recall";

/**
 * Rückruf senden: festhalten, Charge sperren, je Adresse eine Mail und eine Kopie an die Firma
 * einreihen. Gibt Empfänger und gelistete Marktplatz-Bestellungen zurück. Wirft BatchError.
 */
export async function sendBatchRecall(
  tx: Tx,
  tenantId: string,
  batchId: string,
  input: { subject: string; body: string; userId: string | null },
): Promise<{ id: string; recipients: number; marketplace: number }> {
  const subject = input.subject.trim();
  const body = input.body.trim();
  const problem = recallProblem({ subject, body });
  if (problem) throw new BatchError(problem);
  const [batch] = await tx
    .select({ id: stockBatches.id })
    .from(stockBatches)
    .where(eq(stockBatches.id, batchId));
  if (!batch) throw new BatchError("Charge nicht gefunden.");
  const audience = await recallAudience(tx, batchId);
  const [recall] = await tx
    .insert(batchRecalls)
    .values({
      tenantId,
      batchId,
      subject,
      body,
      recipients: audience.mail.length,
      marketplace: audience.marketplace.length,
      sentBy: input.userId,
    })
    .returning({ id: batchRecalls.id });
  await setBatchBlocked(tx, batchId, true);
  const payloads = [
    ...audience.mail.map((m) => ({
      template: BATCH_RECALL_MAIL,
      recallId: recall!.id,
      orderId: m.orderId,
    })),
    { template: BATCH_RECALL_MAIL, recallId: recall!.id, copy: true },
  ];
  await tx
    .insert(jobs)
    .values(
      payloads.map((payload) => ({ tenantId, type: "mail", status: "queued" as const, payload })),
    );
  return {
    id: recall!.id,
    recipients: audience.mail.length,
    marketplace: audience.marketplace.length,
  };
}

export type BatchRecall = typeof batchRecalls.$inferSelect;

export async function listBatchRecalls(tx: Tx, batchId: string): Promise<BatchRecall[]> {
  return tx
    .select()
    .from(batchRecalls)
    .where(eq(batchRecalls.batchId, batchId))
    .orderBy(desc(batchRecalls.createdAt));
}

/** Für die Mail: Rückruf, Charge und Artikel; mit `orderId` die Adresse der Bestellung */
export async function batchRecallMailContext(tx: Tx, recallId: string, orderId?: string) {
  const [row] = await tx
    .select({
      recall: batchRecalls,
      number: stockBatches.number,
      bestBefore: stockBatches.bestBefore,
      productTitle: products.title,
    })
    .from(batchRecalls)
    .innerJoin(stockBatches, eq(stockBatches.id, batchRecalls.batchId))
    .innerJoin(variants, eq(variants.id, stockBatches.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .where(eq(batchRecalls.id, recallId));
  if (!row) return null;
  let email: string | null = null;
  if (orderId) {
    const [order] = await tx
      .select({ email: orders.email })
      .from(orders)
      .where(eq(orders.id, orderId));
    email = order?.email ?? null;
  }
  return { ...row, email };
}

/**
 * MHD je Variante für den Shop: das früheste der Chargen, die verkauft werden (Shop-Lager, nicht
 * abgelaufen, nicht gesperrt, mit Bestand) – so verteilt bookStock auch. Ohne MHD kein Eintrag.
 */
export async function nextBestBefore(tx: Tx, variantIds: string[]): Promise<Map<string, string>> {
  if (variantIds.length === 0) return new Map();
  const rows = await tx
    .select({
      variantId: stockBatches.variantId,
      bestBefore: sql<string | null>`min(${stockBatches.bestBefore})::text`,
    })
    .from(stockBatches)
    .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
    .where(
      and(
        inArray(stockBatches.variantId, variantIds),
        eq(warehouses.sellable, true),
        eq(stockBatches.counted, true),
        gt(stockBatches.onHand, 0),
      ),
    )
    .groupBy(stockBatches.variantId);
  return new Map(rows.flatMap((r) => (r.bestBefore ? [[r.variantId, r.bestBefore] as const] : [])));
}

/* Chargen beim Artikel-Import (Sprint M4) */

/**
 * Bestand einer Charge im Lager auf `target` setzen (Korrektur ins Lagerjournal); die Charge wird
 * angelegt, wenn es sie noch nicht gibt (nicht bei Ziel 0). Wirft BatchError bei anderem MHD
 * derselben Nummer, NegativeStockError wie jede Buchung.
 */
export async function setBatchStock(
  tx: Tx,
  tenantId: string,
  input: {
    variantId: string;
    warehouseId: string;
    number: string;
    bestBefore: string | null;
    target: number;
    note: string;
    userId: string | null;
  },
): Promise<void> {
  const [existing] = await tx
    .select({ id: stockBatches.id })
    .from(stockBatches)
    .where(
      and(
        eq(stockBatches.variantId, input.variantId),
        eq(stockBatches.warehouseId, input.warehouseId),
        sql`lower(${stockBatches.number}) = ${input.number.trim().toLowerCase()}`,
      ),
    );
  if (!existing && input.target === 0) return;
  const batchId = await batchFor(tx, tenantId, input.variantId, input.warehouseId, {
    number: input.number,
    bestBefore: input.bestBefore,
  });
  const [row] = await tx
    .select({ onHand: stockBatches.onHand })
    .from(stockBatches)
    .where(eq(stockBatches.id, batchId));
  const delta = input.target - (row?.onHand ?? 0);
  if (delta === 0) return;
  await bookStock(tx, tenantId, {
    variantId: input.variantId,
    warehouseId: input.warehouseId,
    quantity: delta,
    reason: "correction",
    batchId,
    note: input.note,
    userId: input.userId,
  });
}
