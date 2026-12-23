import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { OptionValues, ProductOption } from "../catalog-rules.js";
import {
  products,
  stockLevels,
  stockMovements,
  user,
  variants,
  warehouses,
  warehouseStock,
} from "../schema/index.js";
import { isSetVariant } from "./sets.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Lagerjournal. Gebucht wird nur über bookStock (Einfügen ins Journal); den Bestand schreibt der
 * Trigger apply_stock_movement (Migration 0009, mehrere Lager seit 0087): je Lager in
 * warehouse_stock, die Summe der Shop-Lager in stock_levels. Alle Funktionen erwarten withTenant.
 */

export type StockReason = (typeof stockMovements.$inferInsert)["reason"];

/** Gründe, die im Admin von Hand gebucht werden dürfen (Verkauf/Storno kommen aus Bestellungen). */
export const MANUAL_STOCK_REASONS = ["receipt", "correction", "shrinkage"] as const;
export type ManualStockReason = (typeof MANUAL_STOCK_REASONS)[number];

/** Buchung auf ein Set: es hat keinen eigenen Bestand (Phase J) */
export class SetStockError extends Error {
  constructor() {
    super("Ein Set hat keinen eigenen Bestand – gebucht wird der Bestand seiner Inhalte.");
  }
}

export class NegativeStockError extends Error {
  constructor() {
    super("Der Bestand würde negativ.");
  }
}

/** Fehler des Triggers „Bestand würde negativ“ erkennen (auch in drizzle-Hüllen). */
export function isNegativeStockError(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { hint?: unknown }).hint === "stock_negative") return true;
  }
  return false;
}

export interface Booking {
  variantId: string;
  quantity: number;
  reason: StockReason;
  note?: string;
  orderId?: string | null;
  userId?: string | null;
  /**
   * Lager der Buchung. Ohne Angabe: Verkauf verteilt auf die Shop-Lager (Standard zuerst), Storno
   * zurück dorthin, woher verkauft wurde, alles andere ins Standard-Lager.
   */
  warehouseId?: string | null;
}

/** Standard-Lager der Firma; fehlt es (neue Firma), wird das „Hauptlager“ angelegt. */
export async function defaultWarehouseId(tx: Tx, tenantId: string): Promise<string> {
  const find = async () =>
    (
      await tx.select({ id: warehouses.id }).from(warehouses).where(eq(warehouses.isDefault, true))
    )[0]?.id;
  const found = await find();
  if (found) return found;
  await tx
    .insert(warehouses)
    .values({ tenantId, name: "Hauptlager", isDefault: true })
    .onConflictDoNothing();
  const created = await find();
  if (!created) throw new Error("Standard-Lager fehlt.");
  return created;
}

type Part = { warehouseId: string; quantity: number };

/** Verkauf: aus den Shop-Lagern nehmen, Standard-Lager zuerst, dann nach Reihenfolge */
async function saleParts(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  const rows = await tx
    .select({ warehouseId: warehouseStock.warehouseId, onHand: warehouseStock.onHand })
    .from(warehouseStock)
    .innerJoin(warehouses, eq(warehouses.id, warehouseStock.warehouseId))
    .where(and(eq(warehouseStock.variantId, booking.variantId), eq(warehouses.sellable, true)))
    .orderBy(desc(warehouses.isDefault), asc(warehouses.position), asc(warehouses.name));
  let open = -booking.quantity;
  const parts: Part[] = [];
  for (const row of rows) {
    if (open === 0) break;
    const take = Math.min(open, row.onHand);
    if (take > 0) {
      parts.push({ warehouseId: row.warehouseId, quantity: -take });
      open -= take;
    }
  }
  // Rest (zu wenig da): ins Standard-Lager – der Trigger lehnt dann ab
  if (open > 0)
    parts.push({ warehouseId: await defaultWarehouseId(tx, tenantId), quantity: -open });
  return parts;
}

/** Storno und Rücksendung: dorthin zurück, woher diese Bestellung die Variante genommen hat */
async function returnParts(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  const rows = await tx
    .select({
      warehouseId: stockMovements.warehouseId,
      out: sql<number>`(-sum(${stockMovements.quantity}))::int`,
    })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.orderId, booking.orderId!),
        eq(stockMovements.variantId, booking.variantId),
        inArray(stockMovements.reason, ["sale", "cancellation", "return"]),
      ),
    )
    .groupBy(stockMovements.warehouseId);
  let open = booking.quantity;
  const parts: Part[] = [];
  for (const row of rows) {
    const back = Math.min(open, row.out);
    if (back > 0) {
      parts.push({ warehouseId: row.warehouseId, quantity: back });
      open -= back;
    }
  }
  if (open > 0) parts.push({ warehouseId: await defaultWarehouseId(tx, tenantId), quantity: open });
  return parts;
}

async function partsFor(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  if (booking.warehouseId)
    return [{ warehouseId: booking.warehouseId, quantity: booking.quantity }];
  if (booking.reason === "sale" && booking.quantity < 0) return saleParts(tx, tenantId, booking);
  if ((booking.reason === "cancellation" || booking.reason === "return") && booking.orderId)
    return returnParts(tx, tenantId, booking);
  return [{ warehouseId: await defaultWarehouseId(tx, tenantId), quantity: booking.quantity }];
}

/** Bucht eine Bewegung und gibt den neuen (verkaufbaren) Bestand zurück. Wirft NegativeStockError. */
export async function bookStock(tx: Tx, tenantId: string, booking: Booking): Promise<number> {
  // Sets (Phase J) haben keinen eigenen Bestand – gebucht werden ihre Inhalte
  if (await isSetVariant(tx, booking.variantId)) throw new SetStockError();
  // Verkauf ohne festes Lager: Kam ein paralleler Kauf dazwischen, neu verteilen
  const attempts = booking.reason === "sale" && !booking.warehouseId ? 3 : 1;
  for (let attempt = 1; ; attempt++) {
    try {
      return await insertBooking(tx, tenantId, booking);
    } catch (error) {
      if (error instanceof NegativeStockError && attempt < attempts) continue;
      throw error;
    }
  }
}

async function insertBooking(tx: Tx, tenantId: string, booking: Booking): Promise<number> {
  try {
    // Sicherungspunkt, damit ein abgelehnter Verkauf nicht die ganze Transaktion abbricht
    return await tx.transaction(async (inner) => {
      for (const part of await partsFor(inner, tenantId, booking)) {
        await inner.insert(stockMovements).values({
          tenantId,
          variantId: booking.variantId,
          warehouseId: part.warehouseId,
          quantity: part.quantity,
          reason: booking.reason,
          note: booking.note ?? "",
          orderId: booking.orderId ?? null,
          createdBy: booking.userId ?? null,
        });
      }
      const [row] = await inner
        .select({ onHand: stockLevels.onHand, sku: variants.sku })
        .from(stockLevels)
        .innerJoin(variants, eq(variants.id, stockLevels.variantId))
        .where(eq(stockLevels.variantId, booking.variantId));
      await enqueueEvent(inner, tenantId, "stock.changed", {
        variant_id: booking.variantId,
        sku: row?.sku,
        quantity: booking.quantity,
        reason: booking.reason,
        on_hand: row?.onHand ?? 0,
      });
      return row?.onHand ?? 0;
    });
  } catch (error) {
    if (isNegativeStockError(error)) throw new NegativeStockError();
    throw error;
  }
}

/** Bestand je Variante; Varianten ohne Buchung haben 0. */
export async function stockForVariants(tx: Tx, variantIds: string[]): Promise<Map<string, number>> {
  const result = new Map(variantIds.map((id) => [id, 0]));
  if (variantIds.length === 0) return result;
  const rows = await tx
    .select({ variantId: stockLevels.variantId, onHand: stockLevels.onHand })
    .from(stockLevels)
    .where(inArray(stockLevels.variantId, variantIds));
  for (const row of rows) result.set(row.variantId, row.onHand);
  return result;
}

/**
 * Umbuchen zwischen zwei Lagern: zwei Journalzeilen „Umbuchung“ (− im einen, + im anderen).
 * Wirft NegativeStockError, wenn im Ausgangslager zu wenig liegt.
 */
export async function transferStock(
  tx: Tx,
  tenantId: string,
  input: {
    variantId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    quantity: number;
    note?: string;
    userId?: string | null;
  },
): Promise<void> {
  if (input.fromWarehouseId === input.toWarehouseId || input.quantity <= 0)
    throw new Error("Ungültige Umbuchung.");
  try {
    await tx.transaction(async (inner) => {
      for (const [warehouseId, quantity] of [
        [input.fromWarehouseId, -input.quantity],
        [input.toWarehouseId, input.quantity],
      ] as const) {
        await inner.insert(stockMovements).values({
          tenantId,
          variantId: input.variantId,
          warehouseId,
          quantity,
          reason: "transfer",
          note: input.note ?? "",
          createdBy: input.userId ?? null,
        });
      }
    });
  } catch (error) {
    if (isNegativeStockError(error)) throw new NegativeStockError();
    throw error;
  }
}

/** Bestand je Variante und Lager (nur Lager mit Buchungen) */
export async function warehouseStockFor(
  tx: Tx,
  variantIds: string[],
): Promise<Map<string, Map<string, number>>> {
  const result = new Map<string, Map<string, number>>(variantIds.map((id) => [id, new Map()]));
  if (variantIds.length === 0) return result;
  const rows = await tx
    .select()
    .from(warehouseStock)
    .where(inArray(warehouseStock.variantId, variantIds));
  for (const row of rows) result.get(row.variantId)?.set(row.warehouseId, row.onHand);
  return result;
}

export interface MovementRow {
  id: string;
  warehouseName: string;
  quantity: number;
  reason: StockReason;
  note: string;
  createdAt: Date;
  createdByName: string | null;
}

export async function listMovements(tx: Tx, variantId: string, limit = 50): Promise<MovementRow[]> {
  return tx
    .select({
      id: stockMovements.id,
      warehouseName: warehouses.name,
      quantity: stockMovements.quantity,
      reason: stockMovements.reason,
      note: stockMovements.note,
      createdAt: stockMovements.createdAt,
      createdByName: user.name,
    })
    .from(stockMovements)
    .innerJoin(warehouses, eq(warehouses.id, stockMovements.warehouseId))
    .leftJoin(user, eq(user.id, stockMovements.createdBy))
    .where(eq(stockMovements.variantId, variantId))
    .orderBy(desc(stockMovements.createdAt))
    .limit(limit);
}

export async function setMinStock(
  tx: Tx,
  variantId: string,
  minStock: number | null,
): Promise<void> {
  await tx.update(variants).set({ minStock }).where(eq(variants.id, variantId));
}

const onHand = sql<number>`coalesce(${stockLevels.onHand}, 0)`;
const isLow = sql<boolean>`(${variants.minStock} is not null and coalesce(${stockLevels.onHand}, 0) <= ${variants.minStock})`;

export interface StockOverviewRow {
  variantId: string;
  productId: string;
  productTitle: string;
  productOptions: ProductOption[];
  optionValues: OptionValues;
  sku: string;
  onHand: number;
  minStock: number | null;
  low: boolean;
  /** Bestand je Lager (Lager-ID → Stück), nur Lager mit Buchungen */
  byWarehouse: Record<string, number>;
}

const byWarehouse = sql<Record<string, number>>`coalesce((
  select jsonb_object_agg(s.warehouse_id, s.on_hand) from ${warehouseStock} s
  where s.variant_id = ${variants.id}
), '{}'::jsonb)`;

/**
 * Bestand aller Varianten außer Sets; `lowOnly` = nur Mindestbestand erreicht oder unterschritten,
 * `warehouseId` = nur, was in diesem Lager liegt.
 */
export async function listStockOverview(
  tx: Tx,
  filter: { q?: string | undefined; lowOnly?: boolean; warehouseId?: string | undefined } = {},
): Promise<StockOverviewRow[]> {
  // Sets (Phase J) haben keinen eigenen Bestand; im Lager stehen ihre Inhalte
  const conditions: SQL[] = [eq(products.isSet, false)];
  if (filter.warehouseId)
    conditions.push(
      sql`exists (select 1 from ${warehouseStock} s where s.variant_id = ${variants.id} and s.warehouse_id = ${filter.warehouseId} and s.on_hand > 0)`,
    );
  const q = filter.q?.trim();
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      or(
        ilike(products.title, pattern),
        ilike(variants.sku, pattern),
        ilike(variants.ean, pattern),
      )!,
    );
  }
  if (filter.lowOnly) conditions.push(and(isNotNull(variants.minStock), isLow)!);
  return tx
    .select({
      variantId: variants.id,
      productId: products.id,
      productTitle: products.title,
      productOptions: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      onHand,
      minStock: variants.minStock,
      low: isLow,
      byWarehouse,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(sql`${isLow} desc`, asc(products.title), asc(variants.position));
}

export async function countLowStock(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(and(isLow, eq(products.isSet, false)));
  return row?.n ?? 0;
}
