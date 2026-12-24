import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { products, stockBins, stockMovements, variants, warehouses } from "../schema/catalog.js";
import type { Address } from "../schema/customers.js";
import { orderItems, orders } from "../schema/orders.js";
import { companyProfiles } from "../schema/tenant.js";
import type { GiftInfo } from "../subscription-rules.js";
import { orderBatches } from "./batches.js";

/*
 * Lieferschein und Packliste (Phase L). Beides zeigt, was ins Paket gehört – ohne Preise. Sets
 * und Abo-Boxen stehen mit ihrem Inhalt da (Momentaufnahme aus der Bestellung), weil dieser
 * gepackt wird. Positionen ohne Versand (Downloads, Gutscheine, Einrichtungsgebühr) fehlen.
 */

export const MAX_PACKING_ORDERS = 50;

export interface PackingPart {
  variantId: string | null;
  sku: string;
  title: string;
  quantity: number;
  /** Lagerplatz (M1) im Lager, aus dem die Bestellung den Artikel nimmt; null = keiner */
  bin: string | null;
  /** Chargen (M2), aus denen die Bestellung gebucht wurde; leer = ohne Charge */
  batches?: PackingBatch[];
}

export interface PackingBatch {
  number: string;
  bestBefore: string | null;
  quantity: number;
}

export interface PackingLine extends PackingPart {
  label: string;
  /** Inhalt eines Sets bzw. einer Box, Mengen schon mal der Positionsmenge; sonst null */
  contents: PackingPart[] | null;
}

export interface PackingOrder {
  id: string;
  number: number;
  createdAt: Date;
  shippedAt: Date | null;
  test: boolean;
  shippingAddress: Address;
  carrier: string | null;
  trackingNumber: string | null;
  giftInfo: GiftInfo | null;
  lines: PackingLine[];
}

export interface PackingSender {
  name: string;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  email: string | null;
  phone: string | null;
}

/** Absender für Lieferschein und Packliste; ohne Firmenprofil der Name des Mandanten */
export async function packingSender(tx: Tx, fallbackName: string): Promise<PackingSender> {
  const [p] = await tx.select().from(companyProfiles);
  return {
    name: p?.legalName || fallbackName,
    street: p?.street ?? null,
    postalCode: p?.postalCode ?? null,
    city: p?.city ?? null,
    country: p?.country ?? "DE",
    email: p?.email ?? null,
    phone: p?.phone ?? null,
  };
}

/**
 * Bestellungen mit Versand zum Packen, in der Reihenfolge von `ids`. Unbekannte, stornierte
 * und Bestellungen ohne Versand fallen weg.
 */
export async function packingOrders(tx: Tx, ids: string[]): Promise<PackingOrder[]> {
  if (ids.length === 0) return [];
  const heads = await tx
    .select()
    .from(orders)
    .where(
      and(inArray(orders.id, ids), eq(orders.ships, true), sql`${orders.status} <> 'cancelled'`),
    );
  if (heads.length === 0) return [];
  const items = await tx
    .select({
      orderId: orderItems.orderId,
      variantId: orderItems.variantId,
      sku: orderItems.sku,
      title: orderItems.title,
      label: orderItems.label,
      quantity: orderItems.quantity,
      selection: orderItems.selection,
      delivery: products.delivery,
    })
    .from(orderItems)
    .leftJoin(variants, eq(variants.id, orderItems.variantId))
    .leftJoin(products, eq(products.id, variants.productId))
    .where(
      inArray(
        orderItems.orderId,
        heads.map((h) => h.id),
      ),
    )
    .orderBy(asc(orderItems.title), asc(orderItems.label));

  // Artikelnummern der Inhalte (die Momentaufnahme kennt nur Titel und Menge)
  const partIds = [...new Set(items.flatMap((i) => (i.selection ?? []).map((s) => s.variantId)))];
  const skus = new Map<string, string>();
  if (partIds.length > 0)
    for (const v of await tx
      .select({ id: variants.id, sku: variants.sku })
      .from(variants)
      .where(inArray(variants.id, partIds)))
      skus.set(v.id, v.sku);

  const binOf = await packingBins(
    tx,
    heads.map((h) => h.id),
    [...new Set([...items.flatMap((i) => (i.variantId ? [i.variantId] : [])), ...partIds])],
  );

  const batches = await orderBatches(
    tx,
    heads.map((h) => h.id),
  );
  const batchesOf = (orderId: string, variantId: string | null) =>
    (variantId && batches.get(`${orderId}:${variantId}`)) || [];

  const byOrder = new Map<string, PackingLine[]>();
  for (const i of items) {
    // Ohne Variante und ohne Artikelnummer: Gebühr o. Ä.; gelöschte Artikel behalten die SKU
    if (i.variantId === null && !i.sku) continue;
    if (i.delivery === "none") continue;
    const lines = byOrder.get(i.orderId) ?? [];
    lines.push({
      variantId: i.variantId,
      sku: i.sku,
      title: i.title,
      label: i.label,
      quantity: i.quantity,
      bin: i.variantId ? binOf(i.orderId, i.variantId) : null,
      batches: batchesOf(i.orderId, i.variantId),
      contents:
        i.selection && i.selection.length > 0
          ? i.selection.map((s) => ({
              variantId: s.variantId,
              sku: skus.get(s.variantId) ?? "",
              title: s.title,
              quantity: s.quantity * i.quantity,
              bin: binOf(i.orderId, s.variantId),
              batches: batchesOf(i.orderId, s.variantId),
            }))
          : null,
    });
    byOrder.set(i.orderId, lines);
  }

  const order = new Map(ids.map((id, i) => [id, i]));
  return heads
    .map((h) => ({
      id: h.id,
      number: h.number,
      createdAt: h.createdAt,
      shippedAt: h.shippedAt,
      test: h.test,
      shippingAddress: h.shippingAddress,
      carrier: h.carrier,
      trackingNumber: h.trackingNumber,
      giftInfo: h.giftInfo ?? null,
      lines: byOrder.get(h.id) ?? [],
    }))
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

/**
 * Lagerplatz je Bestellung und Variante: im Lager, aus dem der Verkauf gebucht wurde (bei
 * mehreren das mit der größten Menge), sonst im Standard-Lager.
 */
async function packingBins(
  tx: Tx,
  orderIds: string[],
  variantIds: string[],
): Promise<(orderId: string, variantId: string) => string | null> {
  if (variantIds.length === 0) return () => null;
  const bins = await tx
    .select({
      variantId: stockBins.variantId,
      warehouseId: stockBins.warehouseId,
      bin: stockBins.bin,
    })
    .from(stockBins)
    .where(inArray(stockBins.variantId, variantIds));
  if (bins.length === 0) return () => null;
  const sold = await tx
    .select({
      orderId: stockMovements.orderId,
      variantId: stockMovements.variantId,
      warehouseId: stockMovements.warehouseId,
      quantity: sql<number>`(-sum(${stockMovements.quantity}))::int`,
    })
    .from(stockMovements)
    .where(
      and(
        inArray(stockMovements.orderId, orderIds),
        inArray(stockMovements.variantId, variantIds),
        inArray(stockMovements.reason, ["sale", "cancellation"]),
      ),
    )
    .groupBy(stockMovements.orderId, stockMovements.variantId, stockMovements.warehouseId);
  const [main] = await tx
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(eq(warehouses.isDefault, true));
  const binAt = new Map(bins.map((b) => [`${b.variantId}:${b.warehouseId}`, b.bin]));
  const from = new Map<string, { warehouseId: string; quantity: number }>();
  for (const row of sold) {
    const key = `${row.orderId}:${row.variantId}`;
    const best = from.get(key);
    if (row.quantity > 0 && (!best || row.quantity > best.quantity))
      from.set(key, { warehouseId: row.warehouseId, quantity: row.quantity });
  }
  return (orderId, variantId) => {
    const warehouseId = from.get(`${orderId}:${variantId}`)?.warehouseId ?? main?.id;
    return (warehouseId && binAt.get(`${variantId}:${warehouseId}`)) || null;
  };
}

/** Bezahlt, mit Versand, noch nicht versendet – älteste zuerst */
export async function ordersToPack(tx: Tx, limit = 200) {
  return tx
    .select({
      id: orders.id,
      number: orders.number,
      createdAt: orders.createdAt,
      test: orders.test,
      shippingAddress: orders.shippingAddress,
      giftInfo: orders.giftInfo,
      // "orders"."id" ausgeschrieben – Drizzle schreibt in Unterabfragen sonst nur "id"
      items: sql<number>`(select coalesce(sum(i.quantity), 0)::int from order_items i
        left join variants v on v.id = i.variant_id
        left join products p on p.id = v.product_id
        where i.order_id = "orders"."id" and (i.variant_id is not null or i.sku <> '')
          and coalesce(p.delivery, 'ship') <> 'none')`,
    })
    .from(orders)
    .where(and(eq(orders.status, "paid"), eq(orders.ships, true)))
    .orderBy(asc(orders.createdAt))
    .limit(limit);
}

export interface PickRow {
  bin: string | null;
  /** Chargen (M2) summiert über die Bestellungen, früheste MHD zuerst */
  batches: PackingBatch[];
  sku: string;
  title: string;
  quantity: number;
  /** Bestellnummer → Menge darin */
  orders: { number: number; quantity: number }[];
}

/**
 * Packliste: was aus dem Lager geholt wird, über alle Bestellungen summiert. Sets und Boxen
 * zählen mit ihrem Inhalt, gleiche Artikel aus Sets und Einzelkäufen landen in einer Zeile.
 * Sortiert nach Lagerplatz (M1) – ein Weg durchs Lager –, ohne Platz danach nach Artikelnummer,
 * ohne Nummer nach Titel. Liegt ein Artikel für verschiedene Bestellungen an zwei Plätzen,
 * stehen zwei Zeilen da.
 */
export function pickList(packing: PackingOrder[]): PickRow[] {
  const rows = new Map<string, PickRow>();
  for (const o of packing) {
    for (const line of o.lines) {
      const parts: PackingPart[] = line.contents ?? [
        { ...line, title: line.label ? `${line.title} (${line.label})` : line.title },
      ];
      for (const p of parts) {
        const key = `${p.variantId ?? `sku:${p.sku}:${p.title}`}@${p.bin ?? ""}`;
        const row = rows.get(key) ?? {
          bin: p.bin,
          batches: [],
          sku: p.sku,
          title: p.title,
          quantity: 0,
          orders: [],
        };
        row.quantity += p.quantity;
        for (const b of p.batches ?? []) {
          const same = row.batches.find((x) => x.number === b.number);
          if (same) same.quantity += b.quantity;
          else row.batches.push({ ...b });
        }
        const entry = row.orders.find((e) => e.number === o.number);
        if (entry) entry.quantity += p.quantity;
        else row.orders.push({ number: o.number, quantity: p.quantity });
        rows.set(key, row);
      }
    }
  }
  for (const row of rows.values())
    row.batches.sort((a, b) => (a.bestBefore ?? "9999").localeCompare(b.bestBefore ?? "9999"));
  return [...rows.values()].sort((a, b) => {
    if (a.bin && b.bin && a.bin !== b.bin)
      return a.bin.localeCompare(b.bin, "de", { numeric: true });
    if (Boolean(a.bin) !== Boolean(b.bin)) return a.bin ? -1 : 1;
    if (a.sku && b.sku) return a.sku.localeCompare(b.sku, "de", { numeric: true });
    if (a.sku !== b.sku) return a.sku ? -1 : 1;
    return a.title.localeCompare(b.title, "de");
  });
}
