import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt } from "./columns.js";
import { invoices } from "./invoices.js";
import { orderItems, orders } from "./orders.js";
import { tenantId } from "./tenant.js";

/*
 * Rücksendungen nach dem Versand (Sprint C8). Eine Rücksendung hält fest, welche Positionen in
 * welcher Menge zurückkamen und ob sie wieder ins Lager gehen. Die Erstattung (beim
 * Zahlungsanbieter, von Hand oder mit der offenen Rechnung verrechnet) und die Gutschrift als
 * eigener Beleg (`invoices.kind = 'credit_note'`) folgen im selben oder einem späteren Schritt.
 * Löschen darf die App nicht (Migration 0105) – sie sind Grundlage der Buchhaltung.
 */

export const RETURN_REASONS = ["withdrawal", "defective", "wrong_item", "other"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/**
 * open: Erstattung steht noch aus · refunded: beim Anbieter erstattet · manual: selbst
 * zurückzuüberweisen · credited: mit der offenen Rechnung verrechnet · none: kein Betrag
 */
export const REFUND_STATUSES = ["open", "refunded", "manual", "credited", "none"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const orderReturns = pgTable(
  "order_returns",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    reason: text().$type<ReturnReason>().notNull(),
    note: text().notNull().default(""),
    /** Erstattung brutto (Cent): Positionen nach Rabattanteil plus erstatteter Versand */
    itemsAmount: integer().notNull(),
    shippingAmount: integer().notNull().default(0),
    refundStatus: text().$type<RefundStatus>().notNull().default("open"),
    /** Erstattung beim Anbieter, z. B. re_… bei Mollie */
    refundRef: text(),
    refundedAt: timestamp({ withTimezone: true }),
    refundedBy: text().references(() => user.id, { onDelete: "set null" }),
    /** Gutschrift zu dieser Rücksendung (Fremdschlüssel gleiche Firma in Migration 0105) */
    creditNoteId: uuid(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("order_returns_id_tenant").on(t.id, t.tenantId),
    index().on(t.orderId),
    foreignKey({
      name: "order_returns_order_same_tenant",
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
    }),
    foreignKey({
      name: "order_returns_credit_note_same_tenant",
      columns: [t.creditNoteId, t.tenantId],
      foreignColumns: [invoices.id, invoices.tenantId],
    }),
    check(
      "order_returns_values",
      sql`${t.reason} in ('withdrawal', 'defective', 'wrong_item', 'other')
        and ${t.refundStatus} in ('open', 'refunded', 'manual', 'credited', 'none')
        and ${t.itemsAmount} >= 0 and ${t.shippingAmount} >= 0 and length(${t.note}) <= 1000`,
    ),
  ],
);

export const orderReturnItems = pgTable(
  "order_return_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    returnId: uuid().notNull(),
    orderItemId: uuid().notNull(),
    quantity: integer().notNull(),
    /** Zurück ins Lager (true) oder nicht mehr verkaufbar (false, keine Buchung) */
    restock: boolean().notNull(),
    /** Erstattung der Zeile brutto (Cent), nach Rabattanteil */
    amount: integer().notNull(),
  },
  (t) => [
    index().on(t.returnId),
    index().on(t.orderItemId),
    foreignKey({
      name: "order_return_items_return_same_tenant",
      columns: [t.returnId, t.tenantId],
      foreignColumns: [orderReturns.id, orderReturns.tenantId],
    }),
    foreignKey({
      name: "order_return_items_item_same_tenant",
      columns: [t.orderItemId, t.tenantId],
      foreignColumns: [orderItems.id, orderItems.tenantId],
    }),
    check("order_return_items_values", sql`${t.quantity} > 0 and ${t.amount} >= 0`),
  ],
);
