import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import type { BoxItem } from "../box-rules.js";
import { products, variants } from "../schema/catalog.js";
import { jobs } from "../schema/jobs.js";
import { orderItems, orders, shipmentItems, shipments } from "../schema/orders.js";
import { shippingLabels } from "../schema/shipping.js";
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
 * Seit L3 auch für eBay und Amazon (jede Sendung wird dort gemeldet), über Claude und mit einem
 * Etikett je Sendung. Alle Funktionen erwarten withTenant.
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
  /** Retouren-Sendungsnummer (OTTO) */
  returnCarrier: string | null;
  returnTrackingNumber: string | null;
  final: boolean;
  createdAt: Date;
  /** Etikett dieser Sendung (L3) */
  labelId: string | null;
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
  const labels = await tx
    .select({ id: shippingLabels.id, shipmentId: shippingLabels.orderShipmentId })
    .from(shippingLabels)
    .where(
      and(
        eq(shippingLabels.orderId, orderId),
        eq(shippingLabels.status, "created"),
        sql`${shippingLabels.orderShipmentId} is not null`,
      ),
    );
  return heads.map((h) => ({
    id: h.id,
    number: h.number,
    returnCarrier: h.returnCarrier,
    returnTrackingNumber: h.returnTrackingNumber,
    carrier: h.carrier,
    trackingNumber: h.trackingNumber,
    final: h.final,
    createdAt: h.createdAt,
    labelId: labels.find((l) => l.shipmentId === h.id)?.id ?? null,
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
 * Mengen einer geplanten Sendung prüfen, ohne zu buchen – etwa bevor ein Etikett gekauft wird.
 * Gibt die geprüften Zeilen zurück und ob damit alles raus ist.
 */
export async function planShipment(
  tx: Tx,
  orderId: string,
  lines: ShipmentLine[],
): Promise<{ lines: ShipmentLine[]; completes: boolean }> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw new ShipmentError("Bestellung nicht gefunden.");
  if (order.status !== "paid")
    throw new ShipmentError(
      order.status === "shipped"
        ? "Die Bestellung ist schon versendet."
        : "Versenden geht erst, wenn die Bestellung bezahlt ist.",
    );
  if (!order.ships) throw new ShipmentError("Diese Bestellung wird nicht verschickt.");
  const shippable = (await shippableItems(tx, orderId)).map((i) => ({
    id: i.orderItemId,
    quantity: i.quantity,
    shipped: i.shipped,
  }));
  const checked = checkShipment(shippable, lines);
  if (!checked.ok) throw new ShipmentError(checked.error);
  return { lines: checked.lines, completes: completesOrder(shippable, checked.lines) };
}

/**
 * Zeilen einer Sendung per Artikelnummer (Claude, L3): je SKU die Menge, verteilt auf die offenen
 * Positionen mit dieser SKU. Unbekannte SKUs und mehr als offen sind Fehler.
 */
export async function linesBySku(
  tx: Tx,
  orderId: string,
  items: { sku: string; quantity: number }[],
): Promise<ShipmentLine[]> {
  const open = (await shippableItems(tx, orderId)).filter((i) => i.open > 0);
  const lines = new Map<string, number>();
  for (const item of items) {
    const sku = item.sku.trim();
    const matches = open.filter((i) => i.sku.toLowerCase() === sku.toLowerCase());
    if (matches.length === 0)
      throw new ShipmentError(`${sku}: keine offene Position mit dieser Artikelnummer.`);
    let rest = item.quantity;
    for (const m of matches) {
      const free = m.open - (lines.get(m.orderItemId) ?? 0);
      const take = Math.min(free, rest);
      if (take <= 0) continue;
      lines.set(m.orderItemId, (lines.get(m.orderItemId) ?? 0) + take);
      rest -= take;
    }
    if (rest > 0) throw new ShipmentError(`${sku}: nur ${item.quantity - rest} offen.`);
  }
  return [...lines].map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
}

/** Offenes Etikett der Bestellung an eine Sendung hängen (L3) */
async function attachLabel(tx: Tx, orderId: string, labelId: string, shipmentId: string) {
  await tx
    .update(shippingLabels)
    .set({ orderShipmentId: shipmentId })
    .where(
      and(
        eq(shippingLabels.id, labelId),
        eq(shippingLabels.orderId, orderId),
        eq(shippingLabels.status, "created"),
        sql`${shippingLabels.orderShipmentId} is null`,
      ),
    );
}

/**
 * Teil einer bezahlten Bestellung versenden. Ist damit alles raus, ist es der normale Versand
 * (shipOrder: Status „versendet“, Rechnung mit der Versandmail). Sonst eine Teilsendung mit eigener
 * Mail und Webhook `order.partially_shipped`; der Status bleibt „bezahlt“. Bei eBay und Amazon
 * meldet der Abgleich jede Sendung einzeln. `labelId`: das offene Etikett gehört zu dieser Sendung.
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
    labelId?: string | null;
  },
): Promise<{ status: "partial"; shipmentId: string; number: number } | { status: "shipped" }> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new ShipmentError("Bestellung nicht gefunden.");
  const checked = await planShipment(tx, orderId, input.lines);
  const items = await shippableItems(tx, orderId);

  if (checked.completes) {
    const result = await shipOrder(
      tx,
      tenantId,
      orderId,
      { carrier: input.carrier, trackingNumber: input.trackingNumber },
      { userId: input.userId },
    );
    if (result !== "shipped") throw new ShipmentError("Die Bestellung ließ sich nicht versenden.");
    if (input.labelId) {
      const [last] = await tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(and(eq(shipments.orderId, orderId), eq(shipments.final, true)));
      if (last) await attachLabel(tx, orderId, input.labelId, last.id);
    }
    return { status: "shipped" };
  }

  const shipment = await insertShipment(tx, tenantId, orderId, {
    lines: checked.lines,
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
    final: false,
    userId: input.userId,
  });
  if (input.labelId) await attachLabel(tx, orderId, input.labelId, shipment.id);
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
