import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import { formatBestBefore, normalizeBatchNumber } from "../batch-rules.js";
import type { OptionValues, ProductOption } from "../catalog-rules.js";
import {
  products,
  stockBatches,
  stockBins,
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

/** Charge ungültig oder passt nicht (Phase M2) */
export class BatchError extends Error {}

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
  /**
   * Charge (M2): bei einem Abgang genau aus dieser Charge, bei einem Zugang in diese. Ohne
   * Angabe nimmt ein Abgang die Chargen mit dem frühesten MHD zuerst (der Verkauf nur nicht
   * abgelaufene), dann den Bestand ohne Charge.
   */
  batchId?: string | null;
  /** Zugang in eine Charge mit Nummer und MHD – angelegt, falls es sie im Lager nicht gibt */
  batch?: { number: string; bestBefore: string | null } | null;
  /** Fertigung, zu der die Buchung gehört (queries/production.ts) */
  productionId?: string | null;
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

/** batchId: undefined = noch zu verteilen, null = ohne Charge */
type Part = { warehouseId: string; quantity: number; batchId?: string | null };

/**
 * Verkauf aus den Shop-Lagern, nach MHD über alle Lager (KI Automat Sprint 1): erst die Chargen
 * mit dem frühesten MHD, egal in welchem Lager; danach je Lager (Standard zuerst, dann nach
 * Reihenfolge) die Chargen ohne MHD und der Bestand ohne Charge. Abgelaufene und gesperrte
 * Chargen sind nicht verkäuflich. Mit `batchId` genau aus dieser Charge.
 */
async function saleParts(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  if (booking.batchId) {
    const [batch] = await tx
      .select({ warehouseId: stockBatches.warehouseId })
      .from(stockBatches)
      .where(
        and(eq(stockBatches.id, booking.batchId), eq(stockBatches.variantId, booking.variantId)),
      );
    if (!batch) throw new BatchError("Charge nicht gefunden.");
    return [
      { warehouseId: batch.warehouseId, quantity: booking.quantity, batchId: booking.batchId },
    ];
  }
  const stores = await tx
    .select({
      warehouseId: warehouseStock.warehouseId,
      // Bestand ohne Charge = Lagerbestand minus alle Chargen in diesem Lager
      unbatched: sql<number>`("warehouse_stock"."on_hand" - coalesce((select sum(b.on_hand)
        from ${stockBatches} b where b.variant_id = "warehouse_stock"."variant_id"
        and b.warehouse_id = "warehouse_stock"."warehouse_id"), 0))::int`,
    })
    .from(warehouseStock)
    .innerJoin(warehouses, eq(warehouses.id, warehouseStock.warehouseId))
    .where(and(eq(warehouseStock.variantId, booking.variantId), eq(warehouses.sellable, true)))
    .orderBy(desc(warehouses.isDefault), asc(warehouses.position), asc(warehouses.name));
  const rank = new Map(stores.map((row, i) => [row.warehouseId, i]));
  const batches = (
    await tx
      .select({
        id: stockBatches.id,
        warehouseId: stockBatches.warehouseId,
        onHand: stockBatches.onHand,
        bestBefore: stockBatches.bestBefore,
      })
      .from(stockBatches)
      .where(
        and(
          eq(stockBatches.variantId, booking.variantId),
          eq(stockBatches.counted, true),
          gt(stockBatches.onHand, 0),
        ),
      )
      .orderBy(sql`${stockBatches.bestBefore} asc nulls last`, asc(stockBatches.createdAt))
  ).filter((b) => rank.has(b.warehouseId));
  // Reihenfolge: datierte Chargen nach MHD (gleiches Datum: Lager-Reihenfolge), dann je Lager
  // die Chargen ohne MHD und der Bestand ohne Charge
  const dated = batches
    .filter((b) => b.bestBefore)
    .sort((a, b) =>
      a.bestBefore === b.bestBefore
        ? rank.get(a.warehouseId)! - rank.get(b.warehouseId)!
        : a.bestBefore! < b.bestBefore!
          ? -1
          : 1,
    );
  const sources: Part[] = dated.map((b) => ({
    warehouseId: b.warehouseId,
    quantity: b.onHand,
    batchId: b.id,
  }));
  for (const store of stores) {
    for (const b of batches)
      if (!b.bestBefore && b.warehouseId === store.warehouseId)
        sources.push({ warehouseId: b.warehouseId, quantity: b.onHand, batchId: b.id });
    if (store.unbatched > 0)
      sources.push({ warehouseId: store.warehouseId, quantity: store.unbatched, batchId: null });
  }
  let open = -booking.quantity;
  const parts: Part[] = [];
  for (const source of sources) {
    if (open === 0) break;
    const take = Math.min(open, source.quantity);
    parts.push({ ...source, quantity: -take });
    open -= take;
  }
  // Rest (zu wenig da): ins Standard-Lager ohne Charge – der Trigger lehnt dann ab
  if (open > 0)
    parts.push({
      warehouseId: await defaultWarehouseId(tx, tenantId),
      quantity: -open,
      batchId: null,
    });
  return parts;
}

/** Storno und Rücksendung: dorthin zurück, woher diese Bestellung die Variante genommen hat */
async function returnParts(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  const rows = await tx
    .select({
      warehouseId: stockMovements.warehouseId,
      batchId: stockMovements.batchId,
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
    .groupBy(stockMovements.warehouseId, stockMovements.batchId)
    // Erst in die Chargen zurück, aus denen verkauft wurde (M2)
    .orderBy(sql`${stockMovements.batchId} is null`);
  let open = booking.quantity;
  const parts: Part[] = [];
  for (const row of rows) {
    const back = Math.min(open, row.out);
    if (back > 0) {
      parts.push({ warehouseId: row.warehouseId, quantity: back, batchId: row.batchId });
      open -= back;
    }
  }
  if (open > 0) parts.push({ warehouseId: await defaultWarehouseId(tx, tenantId), quantity: open });
  return parts;
}

async function partsFor(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
  // Offene Teile je Lager zusammenfassen, damit keine Charge doppelt verplant wird
  const parts: Part[] = [];
  for (const part of await warehouseParts(tx, tenantId, booking)) {
    const same = parts.find(
      (p) =>
        p.batchId === undefined &&
        part.batchId === undefined &&
        p.warehouseId === part.warehouseId &&
        Math.sign(p.quantity) === Math.sign(part.quantity),
    );
    if (same) same.quantity += part.quantity;
    else parts.push({ ...part });
  }
  const result: Part[] = [];
  for (const part of parts) {
    if (part.batchId !== undefined) result.push(part);
    else if (booking.batchId) result.push({ ...part, batchId: booking.batchId });
    // Menge 0: unverändert durchreichen – die Datenbank lehnt sie ab
    else if (part.quantity === 0) result.push({ ...part, batchId: null });
    else if (part.quantity > 0)
      result.push({
        ...part,
        batchId: booking.batch
          ? await batchFor(tx, tenantId, booking.variantId, part.warehouseId, booking.batch)
          : null,
      });
    else
      result.push(
        ...(await fefoParts(
          tx,
          booking.variantId,
          part.warehouseId,
          -part.quantity,
          // Verkauf und Fertigung nehmen nur verkäufliche Chargen (nicht abgelaufen, gesperrt
          // oder im Angebot)
          booking.reason === "sale" || booking.reason === "production",
        )),
      );
  }
  return result;
}

/**
 * Abgang nach MHD (first expired, first out): Chargen mit dem frühesten MHD zuerst, ohne MHD
 * danach, zuletzt der Bestand ohne Charge. `sellableOnly` = abgelaufene Chargen auslassen.
 */
async function fefoParts(
  tx: Tx,
  variantId: string,
  warehouseId: string,
  quantity: number,
  sellableOnly: boolean,
): Promise<Part[]> {
  const conditions = [
    eq(stockBatches.variantId, variantId),
    eq(stockBatches.warehouseId, warehouseId),
    gt(stockBatches.onHand, 0),
  ];
  if (sellableOnly) conditions.push(eq(stockBatches.counted, true));
  const batches = await tx
    .select({ id: stockBatches.id, onHand: stockBatches.onHand })
    .from(stockBatches)
    .where(and(...conditions))
    .orderBy(sql`${stockBatches.bestBefore} asc nulls last`, asc(stockBatches.createdAt));
  let open = quantity;
  const parts: Part[] = [];
  for (const b of batches) {
    if (open === 0) break;
    const take = Math.min(open, b.onHand);
    parts.push({ warehouseId, quantity: -take, batchId: b.id });
    open -= take;
  }
  // Rest ohne Charge – reicht er nicht, lehnt der Trigger ab
  if (open > 0) parts.push({ warehouseId, quantity: -open, batchId: null });
  return parts;
}

/** Charge im Lager finden oder anlegen. Wirft BatchError bei anderem MHD derselben Nummer. */
export async function batchFor(
  tx: Tx,
  tenantId: string,
  variantId: string,
  warehouseId: string,
  input: { number: string; bestBefore: string | null },
): Promise<string> {
  const number = normalizeBatchNumber(input.number);
  if (!number) throw new BatchError("Chargennummer: 1 bis 40 Zeichen.");
  const find = async () =>
    (
      await tx
        .select({ id: stockBatches.id, bestBefore: stockBatches.bestBefore })
        .from(stockBatches)
        .where(
          and(
            eq(stockBatches.variantId, variantId),
            eq(stockBatches.warehouseId, warehouseId),
            sql`lower(${stockBatches.number}) = ${number.toLowerCase()}`,
          ),
        )
    )[0];
  let found = await find();
  if (!found) {
    await tx
      .insert(stockBatches)
      .values({ tenantId, variantId, warehouseId, number, bestBefore: input.bestBefore })
      .onConflictDoNothing();
    found = await find();
  }
  if (!found) throw new BatchError("Charge konnte nicht angelegt werden.");
  if ((found.bestBefore ?? null) !== (input.bestBefore ?? null))
    throw new BatchError(
      `Charge „${number}“ gibt es schon mit ${formatBestBefore(found.bestBefore)} – bitte das MHD prüfen.`,
    );
  return found.id;
}

async function warehouseParts(tx: Tx, tenantId: string, booking: Booking): Promise<Part[]> {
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
          batchId: part.batchId ?? null,
          productionId: booking.productionId ?? null,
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
 * Umbuchen zwischen zwei Lagern: Journalzeilen „Umbuchung“ (− im einen, + im anderen). Chargen
 * (M2) wandern mit Nummer und MHD mit; ohne `batchId` nach MHD (früheste zuerst).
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
    batchId?: string | null;
  },
): Promise<void> {
  if (input.fromWarehouseId === input.toWarehouseId || input.quantity <= 0)
    throw new Error("Ungültige Umbuchung.");
  try {
    await tx.transaction(async (inner) => {
      const out = input.batchId
        ? [
            {
              warehouseId: input.fromWarehouseId,
              quantity: -input.quantity,
              batchId: input.batchId,
            },
          ]
        : await fefoParts(inner, input.variantId, input.fromWarehouseId, input.quantity, false);
      for (const part of out) {
        let target: string | null = null;
        if (part.batchId) {
          const [source] = await inner
            .select({ number: stockBatches.number, bestBefore: stockBatches.bestBefore })
            .from(stockBatches)
            .where(eq(stockBatches.id, part.batchId));
          if (!source) throw new BatchError("Charge nicht gefunden.");
          target = await batchFor(inner, tenantId, input.variantId, input.toWarehouseId, source);
        }
        for (const [warehouseId, quantity, batchId] of [
          [input.fromWarehouseId, part.quantity, part.batchId ?? null],
          [input.toWarehouseId, -part.quantity, target],
        ] as const) {
          await inner.insert(stockMovements).values({
            tenantId,
            variantId: input.variantId,
            warehouseId,
            quantity,
            reason: "transfer",
            note: input.note ?? "",
            batchId,
            createdBy: input.userId ?? null,
          });
        }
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
  /** Lagerplatz je Lager (Lager-ID → Platz), Phase M1 */
  bins: Record<string, string>;
  /** Chargenpflicht (M2) */
  batchTracked: boolean;
}

const bins = sql<Record<string, string>>`coalesce((
  select jsonb_object_agg(b.warehouse_id, b.bin) from ${stockBins} b
  where b.variant_id = ${variants.id}
), '{}'::jsonb)`;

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
        sql`exists (select 1 from ${stockBins} b where b.variant_id = ${variants.id} and b.bin ilike ${pattern})`,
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
      bins,
      batchTracked: products.batchTracked,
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

/* Lagerplätze (Phase M1) */

export const MAX_BIN_LENGTH = 40;

/** Lagerplatz normalisieren: Leerzeichen zusammenziehen; leer = keiner. null bei zu lang. */
export function normalizeBin(input: string): string | null {
  const bin = input.trim().replace(/\s+/g, " ");
  return bin.length > MAX_BIN_LENGTH ? null : bin;
}

/** Lagerplatz setzen; leerer Text entfernt ihn */
export async function setStockBin(
  tx: Tx,
  tenantId: string,
  input: { variantId: string; warehouseId: string; bin: string },
): Promise<void> {
  const bin = normalizeBin(input.bin);
  if (bin === null) throw new Error(`Lagerplatz höchstens ${MAX_BIN_LENGTH} Zeichen.`);
  if (!bin) {
    await tx
      .delete(stockBins)
      .where(
        and(eq(stockBins.variantId, input.variantId), eq(stockBins.warehouseId, input.warehouseId)),
      );
    return;
  }
  await tx
    .insert(stockBins)
    .values({ tenantId, variantId: input.variantId, warehouseId: input.warehouseId, bin })
    .onConflictDoUpdate({
      target: [stockBins.variantId, stockBins.warehouseId],
      set: { bin, updatedAt: new Date() },
    });
}

/** Lagerplätze je Variante (Variante → Lager → Platz) */
export async function binsFor(
  tx: Tx,
  variantIds: string[],
): Promise<Map<string, Map<string, string>>> {
  const result = new Map<string, Map<string, string>>();
  if (variantIds.length === 0) return result;
  const rows = await tx.select().from(stockBins).where(inArray(stockBins.variantId, variantIds));
  for (const row of rows) {
    const map = result.get(row.variantId) ?? new Map<string, string>();
    map.set(row.warehouseId, row.bin);
    result.set(row.variantId, map);
  }
  return result;
}

export interface ScannedVariant {
  variantId: string;
  productTitle: string;
  productOptions: ProductOption[];
  optionValues: OptionValues;
  sku: string;
  ean: string | null;
  batchTracked: boolean;
  isSet: boolean;
}

/**
 * Gescannter Code → Varianten (Scanner im Lager): SKU ohne Groß/Klein, EAN auch mit oder ohne
 * führende Nullen (UPC-A mit 12 Stellen ist eine EAN-13 mit führender 0). Höchstens 5 Treffer –
 * mehrere heißen: Code ist nicht eindeutig.
 */
export async function findVariantsByCode(tx: Tx, code: string): Promise<ScannedVariant[]> {
  const clean = code.trim();
  if (!clean || clean.length > 64) return [];
  const digits = /^\d{6,14}$/.test(clean) ? clean.replace(/^0+/, "") : null;
  return tx
    .select({
      variantId: variants.id,
      productTitle: products.title,
      productOptions: products.options,
      optionValues: variants.optionValues,
      sku: variants.sku,
      ean: variants.ean,
      batchTracked: products.batchTracked,
      isSet: products.isSet,
    })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      or(
        sql`lower(${variants.sku}) = lower(${clean})`,
        eq(variants.ean, clean),
        digits ? sql`ltrim(${variants.ean}, '0') = ${digits}` : undefined,
      ),
    )
    .orderBy(asc(products.title), asc(variants.position))
    .limit(5);
}

/** EAN je Variante – damit der Scanner Positionen auch am Barcode erkennt */
export async function eansFor(tx: Tx, variantIds: string[]): Promise<Map<string, string>> {
  if (variantIds.length === 0) return new Map();
  const rows = await tx
    .select({ id: variants.id, ean: variants.ean })
    .from(variants)
    .where(and(inArray(variants.id, variantIds), isNotNull(variants.ean)));
  return new Map(rows.map((r) => [r.id, r.ean!]));
}
