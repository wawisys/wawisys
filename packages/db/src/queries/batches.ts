import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { addDays, berlinToday, EXPIRY_WARNING_DAYS } from "../batch-rules.js";
import type { OptionValues, ProductOption } from "../catalog-rules.js";
import {
  products,
  stockBatches,
  stockMovements,
  variants,
  warehouses,
  warehouseStock,
} from "../schema/catalog.js";
import type { Address } from "../schema/customers.js";
import { orders } from "../schema/orders.js";
import { BatchError, bookStock } from "./stock.js";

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
  /** false = MHD vorbei, zählt nicht im Shop */
  counted: boolean;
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
};

/** Chargenpflicht am Artikel ein- oder ausschalten */
export async function setBatchTracked(tx: Tx, productId: string, tracked: boolean): Promise<void> {
  await tx
    .update(products)
    .set({ batchTracked: tracked, updatedAt: new Date() })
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
export async function orderBatches(
  tx: Tx,
  orderIds: string[],
): Promise<Map<string, { number: string; bestBefore: string | null; quantity: number }[]>> {
  const result = new Map<
    string,
    { number: string; bestBefore: string | null; quantity: number }[]
  >();
  if (orderIds.length === 0) return result;
  const rows = await tx
    .select({
      orderId: stockMovements.orderId,
      variantId: stockMovements.variantId,
      number: stockBatches.number,
      bestBefore: stockBatches.bestBefore,
      quantity: sql<number>`(-sum(${stockMovements.quantity}))::int`,
    })
    .from(stockMovements)
    .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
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
    list.push({ number: r.number, bestBefore: r.bestBefore, quantity: r.quantity });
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
