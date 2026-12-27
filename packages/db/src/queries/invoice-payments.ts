import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  interestRate,
  interestStart,
  invoiceBalance,
  isBusinessAddress,
  type Balance,
  type InvoiceSettings,
} from "../dunning-rules.js";
import { dunningNotices, invoicePayments } from "../schema/dunning.js";
import { orders } from "../schema/orders.js";
import { getInvoiceSettings, INVOICE_PROVIDER } from "./invoicing.js";
import { markOrderPaid } from "./orders.js";

/*
 * Teilzahlungen und Verzugszinsen auf Rechnungen (Phase O, Sprint O3). Ein Zahlungseingang hat
 * Betrag und Tag; mehrere je Rechnung. Erreichen sie den offenen Betrag (mit Mahngebühren und,
 * wenn eingeschaltet, Zinsen), ist die Rechnung bezahlt. Alle Funktionen erwarten withTenant.
 */

export class InvoicePaymentError extends Error {}

export type InvoicePayment = typeof invoicePayments.$inferSelect;

/** Stand einer Rechnung samt Zinssatz und Beginn der Verzinsung */
export interface InvoiceState extends Balance {
  /** Prozent pro Jahr; null = keine Zinsen */
  rate: number | null;
  interestFrom: Date | null;
}

interface OrderBase {
  id: string;
  total: number;
  credited: number;
  billingAddress: { company?: string | null };
}

/** Stände mehrerer Rechnungen zum Zeitpunkt `asOf` (zwei Abfragen statt einer je Rechnung) */
export async function invoiceStates(
  tx: Tx,
  list: OrderBase[],
  asOf: Date,
  settings?: InvoiceSettings,
): Promise<Map<string, InvoiceState>> {
  const result = new Map<string, InvoiceState>();
  if (list.length === 0) return result;
  const s = settings ?? (await getInvoiceSettings(tx));
  const ids = list.map((o) => o.id);
  const notices = await tx
    .select({
      orderId: dunningNotices.orderId,
      fee: dunningNotices.fee,
      at: dunningNotices.createdAt,
    })
    .from(dunningNotices)
    .where(inArray(dunningNotices.orderId, ids))
    .orderBy(asc(dunningNotices.createdAt));
  const payments = await tx
    .select({
      orderId: invoicePayments.orderId,
      amount: invoicePayments.amount,
      at: invoicePayments.paidAt,
    })
    .from(invoicePayments)
    .where(inArray(invoicePayments.orderId, ids));
  for (const order of list) {
    const own = notices.filter((n) => n.orderId === order.id);
    const rate = interestRate(s, isBusinessAddress(order.billingAddress));
    const interestFrom = rate === null ? null : interestStart(own[0]?.at ?? null);
    const balance = invoiceBalance({
      principal: order.total - order.credited,
      fees: own.filter((n) => n.fee > 0).map((n) => ({ at: n.at, amount: n.fee })),
      payments: payments.filter((p) => p.orderId === order.id),
      interestFrom,
      rate,
      asOf,
    });
    result.set(order.id, { ...balance, rate, interestFrom });
  }
  return result;
}

export async function invoiceState(
  tx: Tx,
  orderId: string,
  asOf = new Date(),
): Promise<InvoiceState | null> {
  const [order] = await tx
    .select({
      id: orders.id,
      total: orders.total,
      credited: orders.credited,
      billingAddress: orders.billingAddress,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.paymentProvider, INVOICE_PROVIDER)));
  if (!order) return null;
  return (await invoiceStates(tx, [order], asOf)).get(order.id) ?? null;
}

export async function listInvoicePayments(tx: Tx, orderId: string): Promise<InvoicePayment[]> {
  return tx
    .select()
    .from(invoicePayments)
    .where(eq(invoicePayments.orderId, orderId))
    .orderBy(asc(invoicePayments.paidAt), asc(invoicePayments.createdAt));
}

const day = (d: Date) =>
  d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium" });
const euro = (cents: number) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

/**
 * Zahlungseingang buchen. Mehr als am Zahlungstag offen ist, geht nicht. Ist danach nichts mehr
 * offen, ist die Rechnung bezahlt (wie „Zahlung eingegangen“ bisher). Wirft InvoicePaymentError.
 */
export async function recordInvoicePayment(
  tx: Tx,
  tenantId: string,
  orderId: string,
  input: { amount: number; paidAt: Date; userId: string | null },
): Promise<{ open: number; settled: boolean }> {
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new InvoicePaymentError("Bitte einen Betrag über 0 € eingeben.");
  const [order] = await tx
    .select({
      id: orders.id,
      total: orders.total,
      credited: orders.credited,
      billingAddress: orders.billingAddress,
      paidAt: orders.paidAt,
      status: orders.status,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.paymentProvider, INVOICE_PROVIDER)))
    .for("update");
  if (!order || order.paidAt || !["paid", "shipped"].includes(order.status))
    throw new InvoicePaymentError("Diese Rechnung ist schon bezahlt oder storniert.");
  const latest = await tx
    .select({ at: sql<Date | null>`max(${invoicePayments.paidAt})` })
    .from(invoicePayments)
    .where(eq(invoicePayments.orderId, orderId));
  const last = latest[0]?.at ? new Date(latest[0].at) : null;
  const asOf = last && last > input.paidAt ? last : input.paidAt;
  const before = (await invoiceStates(tx, [order], asOf)).get(order.id)!;
  if (input.amount > before.open)
    throw new InvoicePaymentError(
      `Offen ${before.open === 0 ? "ist nichts mehr" : `sind am ${day(asOf)} nur ${euro(before.open)}`} – mehr geht nicht.`,
    );
  await tx.insert(invoicePayments).values({
    tenantId,
    orderId,
    amount: input.amount,
    paidAt: input.paidAt,
    createdBy: input.userId,
  });
  await tx
    .update(orders)
    .set({ paidAmount: sql`${orders.paidAmount} + ${input.amount}`, updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  const after = (await invoiceStates(tx, [order], asOf)).get(order.id)!;
  if (after.open > 0) return { open: after.open, settled: false };
  await markOrderPaid(tx, tenantId, orderId, input.paidAt);
  return { open: 0, settled: true };
}

/**
 * Fehlbuchung zurücknehmen. War die Rechnung damit bezahlt, ist sie wieder offen. Wirft
 * InvoicePaymentError.
 */
export async function removeInvoicePayment(
  tx: Tx,
  paymentId: string,
): Promise<{ orderId: string; reopened: boolean }> {
  const [payment] = await tx
    .select()
    .from(invoicePayments)
    .where(eq(invoicePayments.id, paymentId));
  if (!payment) throw new InvoicePaymentError("Zahlung nicht gefunden.");
  const [order] = await tx
    .select({
      id: orders.id,
      total: orders.total,
      credited: orders.credited,
      billingAddress: orders.billingAddress,
      paidAt: orders.paidAt,
      status: orders.status,
    })
    .from(orders)
    .where(eq(orders.id, payment.orderId))
    .for("update");
  if (!order || !["paid", "shipped"].includes(order.status))
    throw new InvoicePaymentError("Bei stornierten Bestellungen bleibt die Zahlung stehen.");
  await tx.delete(invoicePayments).where(eq(invoicePayments.id, paymentId));
  const now = new Date();
  await tx
    .update(orders)
    .set({ paidAmount: sql`greatest(${orders.paidAmount} - ${payment.amount}, 0)`, updatedAt: now })
    .where(eq(orders.id, order.id));
  if (!order.paidAt) return { orderId: order.id, reopened: false };
  const state = (await invoiceStates(tx, [order], now)).get(order.id)!;
  if (state.open === 0) return { orderId: order.id, reopened: false };
  await tx.update(orders).set({ paidAt: null, updatedAt: now }).where(eq(orders.id, order.id));
  return { orderId: order.id, reopened: true };
}
