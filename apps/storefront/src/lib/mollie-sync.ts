import {
  applyPaymentStatus,
  completeMandateUpdate,
  isRenewal,
  withTenant,
  type Order,
} from "@wawisys/db";
import { db } from "./db";
import { getMolliePayment, mollieAccount } from "./mollie";

/**
 * Status einer Mollie-Zahlung abfragen und auf die Bestellung übertragen. Gemeinsam für Webhook
 * und Rückkehr des Kunden; die Zahlung muss per Metadaten zur Bestellung gehören.
 */
export async function syncMolliePayment(tenantId: string, order: Order): Promise<void> {
  // Abo-Lieferung im Rechnungsmodus kann per Zahlungslink trotzdem über Mollie laufen
  const online = order.paymentProvider === "mollie" || isRenewal(order);
  if (!online || !order.paymentRef?.startsWith("tr_") || order.status !== "new") return;
  const account = await withTenant(db, tenantId, (tx) => mollieAccount(tx));
  if (!account) return;
  const payment = await getMolliePayment(account, order.paymentRef, order.test);
  if (payment.metadata?.orderId !== order.id) return;
  await withTenant(db, tenantId, (tx) =>
    applyPaymentStatus(tx, tenantId, order.id, payment.status, {
      customerId: payment.customerId,
      mandateId: payment.mandateId,
    }),
  );
}

/**
 * Mandats-Zahlung aus dem Kundenportal (Sprint S4) abfragen und übernehmen – gemeinsam für
 * Webhook und Rückkehr. Gibt das Ergebnis zurück (null = noch offen oder unbekannt).
 */
export async function syncMandatePayment(
  tenantId: string,
  ref: string,
  test: boolean,
): Promise<"updated" | "failed" | null> {
  const account = await withTenant(db, tenantId, (tx) => mollieAccount(tx));
  if (!account) return null;
  const payment = await getMolliePayment(account, ref, test);
  return withTenant(db, tenantId, (tx) =>
    completeMandateUpdate(tx, tenantId, ref, {
      status: payment.status,
      customerId: payment.customerId,
      mandateId: payment.mandateId,
      test,
    }),
  );
}
