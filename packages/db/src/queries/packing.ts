import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { products, variants } from "../schema/catalog.js";
import type { Address } from "../schema/customers.js";
import { orderItems, orders } from "../schema/orders.js";
import { companyProfiles } from "../schema/tenant.js";
import type { GiftInfo } from "../subscription-rules.js";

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
      contents:
        i.selection && i.selection.length > 0
          ? i.selection.map((s) => ({
              variantId: s.variantId,
              sku: skus.get(s.variantId) ?? "",
              title: s.title,
              quantity: s.quantity * i.quantity,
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
  sku: string;
  title: string;
  quantity: number;
  /** Bestellnummer → Menge darin */
  orders: { number: number; quantity: number }[];
}

/**
 * Packliste: was aus dem Lager geholt wird, über alle Bestellungen summiert. Sets und Boxen
 * zählen mit ihrem Inhalt, gleiche Artikel aus Sets und Einzelkäufen landen in einer Zeile.
 * Sortiert nach Artikelnummer (Lagerplätze gibt es noch nicht), ohne Nummer nach Titel.
 */
export function pickList(packing: PackingOrder[]): PickRow[] {
  const rows = new Map<string, PickRow>();
  for (const o of packing) {
    for (const line of o.lines) {
      const parts: PackingPart[] = line.contents ?? [
        { ...line, title: line.label ? `${line.title} (${line.label})` : line.title },
      ];
      for (const p of parts) {
        const key = p.variantId ?? `sku:${p.sku}:${p.title}`;
        const row = rows.get(key) ?? { sku: p.sku, title: p.title, quantity: 0, orders: [] };
        row.quantity += p.quantity;
        const entry = row.orders.find((e) => e.number === o.number);
        if (entry) entry.quantity += p.quantity;
        else row.orders.push({ number: o.number, quantity: p.quantity });
        rows.set(key, row);
      }
    }
  }
  return [...rows.values()].sort((a, b) => {
    if (a.sku && b.sku) return a.sku.localeCompare(b.sku, "de", { numeric: true });
    if (a.sku !== b.sku) return a.sku ? -1 : 1;
    return a.title.localeCompare(b.title, "de");
  });
}
