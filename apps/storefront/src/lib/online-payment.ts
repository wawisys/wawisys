import {
  abandonOnlineCheckout,
  applyPaymentStatus,
  fetchOnlinePayment,
  getPaymentAccount,
  isOnlineProvider,
  onlineAccessFor,
  onlinePaymentUrls,
  setOrderPayment,
  withTenant,
  type OnlineAccess,
  type OnlineProvider,
  type Order,
  type Tx,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { secretKeys } from "./secret-keys";

/*
 * PayPal und Stripe im Shop (online-payment.ts in @wawisys/db). Der Status kommt immer aus
 * unserer eigenen Abfrage beim Anbieter – bei der Rückkehr des Kunden und im Abgleich des Workers.
 */

export async function onlineAccount(
  tx: Tx,
  provider: OnlineProvider,
): Promise<OnlineAccess | null> {
  const account = await getPaymentAccount(tx, provider);
  return account ? onlineAccessFor(account, secretKeys(), onlinePaymentUrls(env)) : null;
}

/**
 * Status der Zahlung abfragen und auf die Bestellung übertragen (PayPal: freigegebene Zahlung
 * einziehen). `abandoned`: Der Kunde kam über „Abbrechen“ zurück – ist noch nichts bezahlt, wird
 * die Bestellung storniert und die Stripe-Sitzung geschlossen.
 */
export async function syncOnlinePayment(
  tenantId: string,
  order: Order,
  options: { abandoned?: boolean } = {},
): Promise<void> {
  if (!isOnlineProvider(order.paymentProvider) || !order.paymentRef || order.status !== "new")
    return;
  const provider = order.paymentProvider;
  const access = await withTenant(db, tenantId, (tx) => onlineAccount(tx, provider));
  if (!access) return;
  const state = await fetchOnlinePayment(access, order.paymentRef);
  if (state.orderId !== order.id) return;
  let status: string = state.status;
  if (
    status === "open" &&
    options.abandoned &&
    (await abandonOnlineCheckout(access, order.paymentRef))
  ) {
    status = "canceled";
  }
  await withTenant(db, tenantId, async (tx) => {
    if (status === "open") {
      await setOrderPayment(tx, order.id, { ref: order.paymentRef!, status: state.raw });
      return;
    }
    await applyPaymentStatus(tx, tenantId, order.id, status);
  });
}
