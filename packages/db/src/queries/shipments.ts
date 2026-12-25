import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { BoxItem } from "../box-rules.js";
import { products, variants } from "../schema/catalog.js";
import { jobs } from "../schema/jobs.js";
import { orderItems, orders, shipmentItems, shipments } from "../schema/orders.js";
import { shops } from "../schema/tenant.js";
import {
  checkShipment,
  completesOrder,
  openQuantity,
  remainingLines,
  type ShipmentLine,
} from "../shipment-rules.js";
import { MAIL_JOB, shipOrder, type Carrier, type Order } from "./orders.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Teillieferungen (Versand ausbauen). Eine Bestellung kann in mehreren Sendungen rausgehen; erst
 * mit der letzten wird sie „versendet“ (Rechnung, Bewertungsanfrage, order.shipped – shipOrder).
 * Nur Shop-Bestellungen: eBay und Amazon erwarten die Sendung je Bestellung. Alle Funktionen
 * erwarten withTenant.
 */

export class ShipmentError extends Error {}

export const PARTIAL_SHIPPED_MAIL = "order_partially_shipped";

export interface ShipmentItemView {
  orderItemId: string;
  variantId: string | null;
  sku: string;
  title: string;
  label: string;
  /** bestellt */
  quantity: number;
  shipped: number;
  open: number;
  selection: BoxItem[] | null;
}

export interface ShipmentView {
  id: string;
  number: number;
  carrier: string | null;
  trackingNumber: string | null;
  final: boolean;
  createdAt: Date;
  items: { orderItemId: string; sku: string; title: string; label: string; quantity: number }[];
}

/**
 * Positionen mit Paket und was davon schon in Sendungen ist. Ohne Variante und Artikelnummer
 * (Gebühren) und Artikel ohne Versand (Downloads, Gutscheine) fehlen – sie werden nicht gepackt.
 */
export async function shippableItems(tx: Tx, orderId: string): Promise<ShipmentItemView[]> {
  const rows = await tx
    .select({
      id: orderItems.id,
      variantId: orderItems.variantId,
      sku: orderItems.sku,
      title: orderItems.title,
      label: orderItems.label,
      quantity: orderItems.quantity,
      selection: orderItems.selection,
      delivery: products.delivery,
      shipped: sql<number>`(select coalesce(sum(si.quantity), 0)::int from ${shipmentItems} si
        where si.order_item_id = ${orderItems.id})`,
    })
    .from(orderItems)
    .leftJoin(variants, eq(variants.id, orderItems.variantId))
    .leftJoin(products, eq(products.id, variants.productId))
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.title), asc(orderItems.label));
  return rows
    .filter((r) => !(r.variantId === null && !r.sku) && r.delivery !== "none")
    .map((r) => ({
      orderItemId: r.id,
      variantId: r.variantId,
      sku: r.sku,
      title: r.title,
      label: r.label,
      quantity: r.quantity,
      shipped: r.shipped,
      open: openQuantity({ id: r.id, quantity: r.quantity, shipped: r.shipped }),
      selection: r.selection ?? null,
    }));
}

export async function listShipments(tx: Tx, orderId: string): Promise<ShipmentView[]> {
  const heads = await tx
    .select()
    .from(shipments)
    .where(eq(shipments.orderId, orderId))
    .orderBy(asc(shipments.number));
  if (heads.length === 0) return [];
  const items = await tx
    .select({
      shipmentId: shipmentItems.shipmentId,
      orderItemId: shipmentItems.orderItemId,
      quantity: shipmentItems.quantity,
      sku: orderItems.sku,
      title: orderItems.title,
      label: orderItems.label,
    })
    .from(shipmentItems)
    .innerJoin(orderItems, eq(orderItems.id, shipmentItems.orderItemId))
    .where(
      inArray(
        shipmentItems.shipmentId,
        heads.map((h) => h.id),
      ),
    )
    .orderBy(asc(orderItems.title), asc(orderItems.label));
  return heads.map((h) => ({
    id: h.id,
    number: h.number,
    carrier: h.carrier,
    trackingNumber: h.trackingNumber,
    final: h.final,
    createdAt: h.createdAt,
    items: items.filter((i) => i.shipmentId === h.id).map(({ shipmentId: _, ...rest }) => rest),
  }));
}

async function insertShipment(
  tx: Tx,
  tenantId: string,
  orderId: string,
  values: {
    lines: ShipmentLine[];
    carrier: string | null;
    trackingNumber: string | null;
    final: boolean;
    userId?: string | null;
  },
): Promise<{ id: string; number: number }> {
  const [last] = await tx
    .select({ n: sql<number>`coalesce(max(${shipments.number}), 0)::int` })
    .from(shipments)
    .where(eq(shipments.orderId, orderId));
  const [row] = await tx
    .insert(shipments)
    .values({
      tenantId,
      orderId,
      number: (last?.n ?? 0) + 1,
      carrier: values.carrier,
      trackingNumber: values.trackingNumber,
      final: values.final,
      createdBy: values.userId ?? null,
    })
    .returning({ id: shipments.id, number: shipments.number });
  await tx
    .insert(shipmentItems)
    .values(values.lines.map((l) => ({ tenantId, shipmentId: row!.id, ...l })));
  return row!;
}

/**
 * Für shipOrder: Hat die Bestellung schon Teilsendungen, geht der Rest als letzte Sendung raus.
 * Gibt ihre ID zurück; ohne Teilsendungen null (dann gibt es keine Sendungszeilen).
 */
export async function finalShipment(
  tx: Tx,
  tenantId: string,
  order: Order,
  shipment: { carrier: string | null; trackingNumber: string | null; userId?: string | null },
): Promise<string | null> {
  if (!order.partiallyShippedAt) return null;
  const items = await shippableItems(tx, order.id);
  const lines = remainingLines(
    items.map((i) => ({ id: i.orderItemId, quantity: i.quantity, shipped: i.shipped })),
  );
  if (lines.length === 0) return null;
  const { id } = await insertShipment(tx, tenantId, order.id, { ...shipment, lines, final: true });
  return id;
}

/**
 * Teil einer bezahlten Shop-Bestellung versenden. Ist damit alles raus, ist es der normale
 * Versand (shipOrder: Status „versendet“, Rechnung mit der Versandmail). Sonst eine Teilsendung mit
 * eigener Mail und Webhook `order.partially_shipped`; der Status bleibt „bezahlt“.
 */
export async function shipPartial(
  tx: Tx,
  tenantId: string,
  orderId: string,
  input: {
    lines: ShipmentLine[];
    carrier: Carrier | null;
    trackingNumber: string | null;
    userId?: string | null;
  },
): Promise<{ status: "partial"; shipmentId: string; number: number } | { status: "shipped" }> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new ShipmentError("Bestellung nicht gefunden.");
  if (order.status !== "paid")
    throw new ShipmentError(
      order.status === "shipped"
        ? "Die Bestellung ist schon versendet."
        : "Versenden geht erst, wenn die Bestellung bezahlt ist.",
    );
  if (!order.ships) throw new ShipmentError("Diese Bestellung wird nicht verschickt.");
  if (order.channel !== "shop")
    throw new ShipmentError("Bestellungen von eBay und Amazon gehen nur als Ganzes raus.");
  const items = await shippableItems(tx, orderId);
  const shippable = items.map((i) => ({
    id: i.orderItemId,
    quantity: i.quantity,
    shipped: i.shipped,
  }));
  const checked = checkShipment(shippable, input.lines);
  if (!checked.ok) throw new ShipmentError(checked.error);

  if (completesOrder(shippable, checked.lines)) {
    const result = await shipOrder(
      tx,
      tenantId,
      orderId,
      { carrier: input.carrier, trackingNumber: input.trackingNumber },
      { userId: input.userId },
    );
    if (result !== "shipped") throw new ShipmentError("Die Bestellung ließ sich nicht versenden.");
    return { status: "shipped" };
  }

  const shipment = await insertShipment(tx, tenantId, orderId, {
    lines: checked.lines,
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
    final: false,
    userId: input.userId,
  });
  const now = new Date();
  await tx
    .update(orders)
    .set({ partiallyShippedAt: order.partiallyShippedAt ?? now, updatedAt: now })
    .where(eq(orders.id, orderId));
  const byId = new Map(items.map((i) => [i.orderItemId, i]));
  await enqueueEvent(tx, tenantId, "order.partially_shipped", {
    order_id: order.id,
    number: order.number,
    shipment: shipment.number,
    carrier: input.carrier,
    tracking_number: input.trackingNumber,
    items: checked.lines.map((l) => ({
      sku: byId.get(l.orderItemId)!.sku,
      quantity: l.quantity,
    })),
    test: order.test,
  });
  await tx.insert(jobs).values({
    tenantId,
    type: MAIL_JOB,
    status: "queued",
    payload: { template: PARTIAL_SHIPPED_MAIL, orderId, shipmentId: shipment.id },
  });
  return { status: "partial", shipmentId: shipment.id, number: shipment.number };
}

/**
 * Sendungsnummer einer Sendung nachtragen oder ändern. Bei der letzten Sendung zieht die Bestellung
 * mit – dort liest der Marktplatz- und Statusabgleich die Nummer.
 */
export async function updateShipmentTracking(
  tx: Tx,
  orderId: string,
  shipmentId: string,
  values: { carrier: Carrier | null; trackingNumber: string | null },
): Promise<boolean> {
  const [row] = await tx
    .update(shipments)
    .set(values)
    .where(and(eq(shipments.id, shipmentId), eq(shipments.orderId, orderId)))
    .returning({ id: shipments.id, final: shipments.final });
  if (!row) return false;
  if (row.final)
    await tx
      .update(orders)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(orders.id, orderId));
  return true;
}

export interface DeliveryNoteSettings {
  /** Lieferschein als PDF an die Versandmail hängen */
  inMail: boolean;
  /** Lieferschein im Admin nach dem Versenden öffnen (zum Drucken) */
  afterShip: boolean;
}

/** Lieferschein-Einstellungen (Einstellungen → Versand); gelten für alle Shops der Firma */
export async function getDeliveryNoteSettings(tx: Tx): Promise<DeliveryNoteSettings> {
  const [row] = await tx
    .select({ inMail: shops.deliveryNoteInMail, afterShip: shops.deliveryNoteAfterShip })
    .from(shops)
    .orderBy(asc(shops.createdAt))
    .limit(1);
  return row ?? { inMail: false, afterShip: false };
}

export async function setDeliveryNoteSettings(tx: Tx, values: DeliveryNoteSettings): Promise<void> {
  await tx
    .update(shops)
    .set({ deliveryNoteInMail: values.inMail, deliveryNoteAfterShip: values.afterShip });
}
