import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  creditNoteData,
  formatCreditNoteNumber,
  planReturn,
  ReturnRuleError,
  type ReturnLineInput,
} from "../return-rules.js";
import {
  invoices,
  jobs,
  orderItems,
  orderReturnItems,
  orderReturns,
  orders,
  type RefundStatus,
  type ReturnReason,
} from "../schema/index.js";
import { bookBox } from "./boxes.js";
import { getInvoiceForOrder, type Invoice } from "./invoices.js";
import { MAIL_JOB } from "./orders.js";
import { bookStock } from "./stock.js";

/*
 * Rücksendungen nach dem Versand (Sprint C8). Alle Funktionen erwarten withTenant.
 *
 * 1. `createReturn` hält fest, was zurückkam, und bucht den Bestand (Recht `orders:ship`).
 * 2. `settleReturn` schließt die Erstattung ab, erhöht `orders.credited` und legt die Gutschrift
 *    an (Recht `orders:cancel`). Das Geld beim Zahlungsanbieter erstattet der Aufrufer vorher
 *    (apps/admin) mit der Rücksendung als Idempotenz-Schlüssel.
 */

export type OrderReturn = typeof orderReturns.$inferSelect;
export type OrderReturnItem = typeof orderReturnItems.$inferSelect;
export type OrderReturnWithItems = OrderReturn & {
  items: (OrderReturnItem & { sku: string; title: string; label: string })[];
  creditNoteNumber: string | null;
};

export { ReturnRuleError as ReturnError };

/** Rücksendungen einer Bestellung, die älteste zuerst */
export async function listReturns(tx: Tx, orderId: string): Promise<OrderReturnWithItems[]> {
  const rows = await tx
    .select()
    .from(orderReturns)
    .where(eq(orderReturns.orderId, orderId))
    .orderBy(asc(orderReturns.createdAt));
  if (rows.length === 0) return [];
  const items = await tx
    .select({
      item: orderReturnItems,
      sku: orderItems.sku,
      title: orderItems.title,
      label: orderItems.label,
    })
    .from(orderReturnItems)
    .innerJoin(orderItems, eq(orderItems.id, orderReturnItems.orderItemId))
    .where(
      inArray(
        orderReturnItems.returnId,
        rows.map((r) => r.id),
      ),
    );
  const notes = await tx
    .select({ id: invoices.id, number: invoices.displayNumber })
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.kind, "credit_note")));
  return rows.map((r) => ({
    ...r,
    items: items
      .filter((i) => i.item.returnId === r.id)
      .map((i) => ({ ...i.item, sku: i.sku, title: i.title, label: i.label })),
    creditNoteNumber: notes.find((n) => n.id === r.creditNoteId)?.number ?? null,
  }));
}

export async function getReturn(tx: Tx, returnId: string): Promise<OrderReturn | null> {
  const [row] = await tx.select().from(orderReturns).where(eq(orderReturns.id, returnId));
  return row ?? null;
}

/** Bisher zurückgekommen: Zeilen und erstatteter Versand */
async function earlierReturns(tx: Tx, orderId: string) {
  const rows = await listReturns(tx, orderId);
  return {
    lines: rows.flatMap((r) =>
      r.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity, amount: i.amount })),
    ),
    shipping: rows.reduce((a, r) => a + r.shippingAmount, 0),
  };
}

export interface ReturnInput {
  orderId: string;
  reason: ReturnReason;
  note?: string;
  lines: ReturnLineInput[];
  /** Zu erstattender Versand (Cent) */
  shipping: number;
  userId?: string | null;
}

/**
 * Rücksendung anlegen: nur bei versendeten Bestellungen, höchstens was noch nicht zurückkam.
 * Positionen mit `restock` gehen dorthin zurück ins Lager, woher sie verkauft wurden; Ware, die
 * nicht mehr verkaufbar ist, wird nicht gebucht. Wirft ReturnError mit deutscher Meldung.
 */
export async function createReturn(
  tx: Tx,
  tenantId: string,
  input: ReturnInput,
): Promise<OrderReturn> {
  // Sperre: zwei gleichzeitige Rücksendungen derselben Bestellung dürfen nicht zu viel buchen
  const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for("update");
  if (!order) throw new ReturnRuleError("Bestellung nicht gefunden.");
  if (order.status !== "shipped") {
    throw new ReturnRuleError("Rücksendungen gibt es nur für versendete Bestellungen.");
  }
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const plan = planReturn(
    { lines: input.lines, shipping: input.shipping },
    { shippingCost: order.shippingCost, items },
    await earlierReturns(tx, order.id),
  );
  const amount = plan.itemsAmount + plan.shipping;
  const [created] = await tx
    .insert(orderReturns)
    .values({
      tenantId,
      orderId: order.id,
      reason: input.reason,
      note: (input.note ?? "").trim().slice(0, 1000),
      itemsAmount: plan.itemsAmount,
      shippingAmount: plan.shipping,
      refundStatus: amount > 0 ? "open" : "none",
      createdBy: input.userId ?? null,
    })
    .returning();
  await tx.insert(orderReturnItems).values(
    plan.lines.map((l) => ({
      tenantId,
      returnId: created!.id,
      orderItemId: l.orderItemId,
      quantity: l.quantity,
      restock: l.restock,
      amount: l.amount,
    })),
  );
  const note = `Rücksendung Bestellung ${order.number}`;
  for (const line of plan.lines) {
    if (!line.restock) continue;
    const item = items.find((i) => i.id === line.orderItemId)!;
    if (item.selection) {
      await bookBox(tx, tenantId, item.selection, line.quantity, "return", order.id, note);
    } else if (item.variantId) {
      await bookStock(tx, tenantId, {
        variantId: item.variantId,
        quantity: line.quantity,
        reason: "return",
        orderId: order.id,
        note,
        userId: input.userId ?? null,
      });
    }
  }
  return created!;
}

/** Wie das Geld zurückkommt, wenn der Anbieter nicht selbst erstattet */
export function settlementFor(order: {
  paymentProvider: string;
  paidAt: Date | null;
}): "credited" | "manual" {
  return order.paymentProvider === "invoice" && !order.paidAt ? "credited" : "manual";
}

/**
 * Erstattung abschließen. `status`: refunded (Anbieter hat erstattet, mit `refundRef`), manual
 * (Händler überweist selbst) oder credited (mindert die offene Rechnung). Erhöht
 * `orders.credited`, legt die Gutschrift an, wenn es zur Bestellung eine Rechnung gibt, und
 * schickt dem Kunden eine Mail. Nur aus „open“; sonst ReturnError.
 */
export async function settleReturn(
  tx: Tx,
  tenantId: string,
  returnId: string,
  settlement: {
    status: Exclude<RefundStatus, "open" | "none">;
    refundRef?: string | null;
    userId?: string | null;
    now?: Date;
  },
): Promise<{ orderReturn: OrderReturn; creditNote: Invoice | null }> {
  const now = settlement.now ?? new Date();
  const [current] = await tx
    .select()
    .from(orderReturns)
    .where(eq(orderReturns.id, returnId))
    .for("update");
  if (!current) throw new ReturnRuleError("Rücksendung nicht gefunden.");
  if (current.refundStatus !== "open") {
    throw new ReturnRuleError("Diese Rücksendung ist schon abgeschlossen.");
  }
  const amount = current.itemsAmount + current.shippingAmount;
  const [order] = await tx
    .update(orders)
    .set({ credited: sql`${orders.credited} + ${amount}`, updatedAt: now })
    .where(eq(orders.id, current.orderId))
    .returning();
  if (!order) throw new ReturnRuleError("Bestellung nicht gefunden.");

  const invoice = await getInvoiceForOrder(tx, order.id);
  let creditNote: Invoice | null = null;
  if (invoice) {
    const lines = await tx
      .select({ item: orderReturnItems, orderItem: orderItems })
      .from(orderReturnItems)
      .innerJoin(orderItems, eq(orderItems.id, orderReturnItems.orderItemId))
      .where(eq(orderReturnItems.returnId, current.id));
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`invoice_number:${tenantId}`}))`);
    const [max] = await tx
      .select({ n: sql<number | null>`max(${invoices.number})` })
      .from(invoices)
      .where(and(eq(invoices.kind, "credit_note"), eq(invoices.test, order.test)));
    const number = (max?.n ?? 0) + 1;
    const displayNumber = formatCreditNoteNumber(number, order.test);
    const data = creditNoteData(
      invoice,
      lines.map(({ item, orderItem }) => ({
        sku: orderItem.sku,
        title: orderItem.title,
        label: orderItem.label,
        quantity: item.quantity,
        unitPrice: orderItem.unitPrice,
        taxRate: orderItem.taxRate,
        amount: item.amount,
      })),
      current.shippingAmount,
      { status: settlement.status, at: now, reason: current.reason },
    );
    const [inserted] = await tx
      .insert(invoices)
      .values({
        tenantId,
        orderId: order.id,
        kind: "credit_note",
        correctsInvoiceId: invoice.id,
        test: order.test,
        number,
        displayNumber,
        issuedAt: now,
        data,
        filePath: `invoices/${tenantId}/${displayNumber}.pdf`,
      })
      .returning();
    creditNote = inserted ?? null;
  }

  const [updated] = await tx
    .update(orderReturns)
    .set({
      refundStatus: settlement.status,
      refundRef: settlement.refundRef ?? null,
      refundedAt: now,
      refundedBy: settlement.userId ?? null,
      creditNoteId: creditNote?.id ?? null,
    })
    .where(eq(orderReturns.id, current.id))
    .returning();
  await tx.insert(jobs).values({
    tenantId,
    type: MAIL_JOB,
    status: "queued",
    payload: { template: REFUND_MAIL, orderId: order.id, returnId: current.id },
  });
  return { orderReturn: updated!, creditNote };
}

export const REFUND_MAIL = "order_refunded";

/** Gutschriften einer Bestellung, die neueste zuerst */
export async function listCreditNotes(tx: Tx, orderId: string): Promise<Invoice[]> {
  return tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.kind, "credit_note")))
    .orderBy(sql`${invoices.issuedAt} desc`);
}

export async function getCreditNote(tx: Tx, id: string): Promise<Invoice | null> {
  const [row] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), eq(invoices.kind, "credit_note")));
  return row ?? null;
}
