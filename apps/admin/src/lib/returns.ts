import {
  getOrder,
  getReturn,
  isOnlineProvider,
  OnlinePaymentError,
  ReturnError,
  settleReturn,
  settlementFor,
  withTenant,
  type Invoice,
  type OrderReturn,
} from "@wawisys/db";
import { db } from "./db";
import { invoicePdf } from "./invoices";
import { MollieRefundError, refundMolliePayment } from "./mollie";
import { ONLINE_LABEL, refundOnlineOrder } from "./online-payment";

/*
 * Erstattung einer Rücksendung (Sprint C8). Bezahlt über Mollie, PayPal oder Stripe: zuerst dort
 * erstatten – mit der Rücksendung als Idempotenz-Schlüssel, damit ein zweiter Versuch nach einem
 * Absturz nicht doppelt erstattet. Lehnt der Anbieter ab, bleibt die Erstattung offen. Danach in
 * der Datenbank abschließen (Gutschrift, `orders.credited`, Mail) und die PDF ablegen.
 */

export interface RefundResult {
  orderReturn: OrderReturn;
  creditNote: Invoice | null;
  /** Lesbar für den Admin: wie das Geld zurückkommt */
  message: string;
}

export async function refundReturn(
  tenantId: string,
  returnId: string,
  userId: string,
): Promise<RefundResult> {
  const { current, order } = await withTenant(db, tenantId, async (tx) => {
    const current = await getReturn(tx, returnId);
    return { current, order: current ? await getOrder(tx, current.orderId) : null };
  });
  if (!current || !order) throw new ReturnError("Rücksendung nicht gefunden.");
  if (current.refundStatus !== "open") {
    throw new ReturnError("Diese Rücksendung ist schon abgeschlossen.");
  }
  const amount = current.itemsAmount + current.shippingAmount;
  const note = `Rücksendung Bestellung ${order.number}`;
  const key = `return-${current.id}`;

  let refundRef: string | null = null;
  let provider: string | null = null;
  if (order.paidAt && order.paymentRef && order.paymentProvider === "mollie") {
    provider = "Mollie";
    try {
      refundRef = await withTenant(db, tenantId, (tx) =>
        refundMolliePayment(tx, {
          ref: order.paymentRef!,
          total: amount,
          number: order.number,
          test: order.test,
          description: note,
          idempotencyKey: key,
        }),
      );
    } catch (error) {
      if (error instanceof MollieRefundError) throw new ReturnError(error.message);
      throw error;
    }
  } else if (order.paidAt && order.paymentRef && isOnlineProvider(order.paymentProvider)) {
    provider = ONLINE_LABEL[order.paymentProvider];
    try {
      refundRef = await withTenant(db, tenantId, (tx) =>
        refundOnlineOrder(tx, order, { amount, note, key }),
      );
    } catch (error) {
      if (error instanceof OnlinePaymentError) throw new ReturnError(error.message);
      throw error;
    }
  }

  const status = refundRef ? "refunded" : settlementFor(order);
  const result = await withTenant(db, tenantId, (tx) =>
    settleReturn(tx, tenantId, returnId, { status, refundRef, userId }),
  );
  // PDF gleich ablegen; scheitert das, entsteht sie beim ersten Abruf
  if (result.creditNote) await invoicePdf(result.creditNote).catch(() => undefined);

  const euro = (amount / 100).toFixed(2).replace(".", ",");
  const doc = result.creditNote ? ` Gutschrift ${result.creditNote.displayNumber} erstellt.` : "";
  const message =
    status === "refunded"
      ? `${provider} erstattet ${euro} €.${doc}`
      : status === "credited"
        ? `${euro} € mit der offenen Rechnung verrechnet.${doc}`
        : `Bitte ${euro} € selbst an den Kunden überweisen.${doc}`;
  return { ...result, message };
}
