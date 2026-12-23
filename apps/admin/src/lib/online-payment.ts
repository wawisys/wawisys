import {
  applyPaymentStatus,
  fetchOnlinePayment,
  getPaymentAccount,
  isOnlineProvider,
  onlineAccessFor,
  OnlinePaymentError,
  onlinePaymentTenants,
  onlinePaymentUrls,
  openOnlinePaymentOrders,
  refundOnlinePayment,
  setOrderPayment,
  withTenant,
  type OnlineAccess,
  type OnlineProvider,
  type Order,
  type Tx,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { secretKeys } from "./secret-box";

/*
 * PayPal und Stripe im Admin (online-payment.ts in @wawisys/db): Zugang lesen, beim Storno
 * erstatten und offene Zahlungen im Hintergrund abgleichen.
 */

export const ONLINE_LABEL: Record<OnlineProvider, string> = { paypal: "PayPal", stripe: "Stripe" };

export async function adminOnlineAccess(
  tx: Tx,
  provider: OnlineProvider,
): Promise<OnlineAccess | null> {
  const account = await getPaymentAccount(tx, provider);
  return account ? onlineAccessFor(account, secretKeys(), onlinePaymentUrls(env)) : null;
}

/**
 * Bezahlte PayPal-/Stripe-Bestellung erstatten – ganz (Storno) oder einen Teil (Rücksendung, mit
 * eigenem Idempotenz-Schlüssel). Fehler als OnlinePaymentError mit lesbarem Text.
 */
export async function refundOnlineOrder(
  tx: Tx,
  order: Order,
  part?: { amount: number; note: string; key: string },
): Promise<string> {
  const provider = order.paymentProvider;
  if (!isOnlineProvider(provider) || !order.paymentRef)
    throw new OnlinePaymentError("Keine Online-Zahlung.");
  const access = await adminOnlineAccess(tx, provider);
  if (!access) {
    throw new OnlinePaymentError(
      `${ONLINE_LABEL[provider]} ist nicht mehr verbunden (Einstellungen → Zahlung).`,
    );
  }
  try {
    return await refundOnlinePayment(
      access,
      order.paymentRef,
      part?.amount ?? order.total,
      part?.note ?? `Storno Bestellung ${order.number}`,
      part?.key,
    );
  } catch (error) {
    if (error instanceof OnlinePaymentError) {
      throw new OnlinePaymentError(
        `${ONLINE_LABEL[provider]} hat die Erstattung abgelehnt: ${error.message}`,
      );
    }
    throw error;
  }
}

/** Ohne Zustimmung des Kunden verfällt eine PayPal-Zahlung nach so langer Zeit (bei uns) */
const PAYPAL_EXPIRY_MS = 3 * 60 * 60 * 1000;
/** Erst abgleichen, wenn der Kunde Zeit zum Bezahlen hatte */
const MIN_AGE_MS = 5 * 60 * 1000;
/**
 * Lässt sich eine Zahlung so lange nicht abfragen (Anbieter kennt sie nicht, Zugang gewechselt),
 * wird die Bestellung storniert – sonst bliebe der Bestand für immer reserviert
 */
const GIVE_UP_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Abgleich offener PayPal-/Stripe-Bestellungen (Worker, alle paar Minuten): Kunde kam nach der
 * Zahlung nicht zurück → bezahlt (PayPal: wird eingezogen); Sitzung verfallen oder nie
 * freigegeben → storniert, Bestand frei. Fehler einer Bestellung halten die anderen nicht auf.
 */
export async function reconcileOnlinePayments(now = new Date()): Promise<void> {
  for (const tenantId of await onlinePaymentTenants(db)) {
    try {
      const open = await withTenant(db, tenantId, (tx) => openOnlinePaymentOrders(tx));
      for (const order of open) {
        const age = now.getTime() - order.createdAt.getTime();
        if (age < MIN_AGE_MS) continue;
        let settled = false;
        try {
          settled = await reconcileOrder(tenantId, order, now);
        } catch (error) {
          console.error(
            `[zahlung] Abgleich Bestellung ${order.number} (${order.paymentProvider}):`,
            error instanceof Error ? error.message : error,
          );
        }
        if (!settled && age > GIVE_UP_MS) {
          await withTenant(db, tenantId, (tx) =>
            applyPaymentStatus(tx, tenantId, order.id, "expired"),
          );
        }
      }
    } catch (error) {
      console.error(
        "[zahlung] Abgleich PayPal/Stripe:",
        error instanceof Error ? error.message : error,
      );
    }
  }
}

/** true, wenn der Stand beim Anbieter abgefragt und übernommen wurde */
async function reconcileOrder(tenantId: string, order: Order, now: Date): Promise<boolean> {
  const provider = order.paymentProvider as OnlineProvider;
  const access = await withTenant(db, tenantId, (tx) => adminOnlineAccess(tx, provider));
  // Zugang entfernt: nach Ablauf trotzdem stornieren, damit der Bestand frei wird
  if (!access) {
    if (now.getTime() - order.createdAt.getTime() > PAYPAL_EXPIRY_MS)
      await withTenant(db, tenantId, (tx) => applyPaymentStatus(tx, tenantId, order.id, "expired"));
    return true;
  }
  const state = await fetchOnlinePayment(access, order.paymentRef!);
  if (state.orderId !== order.id) return false;
  let status: string = state.status;
  // PayPal: ohne Freigabe nach drei Stunden verfallen lassen (Stripe-Sitzungen verfallen selbst)
  if (
    status === "open" &&
    provider === "paypal" &&
    !state.raw.includes("/") &&
    now.getTime() - order.createdAt.getTime() > PAYPAL_EXPIRY_MS
  ) {
    status = "expired";
  }
  await withTenant(db, tenantId, async (tx) => {
    if (status === "open")
      await setOrderPayment(tx, order.id, { ref: order.paymentRef!, status: state.raw });
    else await applyPaymentStatus(tx, tenantId, order.id, status);
  });
  return true;
}
