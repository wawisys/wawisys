"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  canPayRenewal,
  clientIp,
  getOrderByToken,
  getPaymentAccount,
  lockRenewalPayment,
  mollieUsable,
  setOrderPayment,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import {
  createMollieCustomer,
  createMolliePayment,
  mollieAccount,
  MollieError,
  publicWebhookUrl,
} from "@/lib/mollie";

export interface PayState {
  error?: string;
}

const HOUR = 60 * 60_000;

/**
 * Offene Abo-Lieferung selbst bezahlen (Sprint S3): im Rechnungsmodus statt Überweisung, nach
 * abgelehnter Abbuchung als „Zahlungsart aktualisieren“ – dann als erste Zahlung mit Mollie-Kunde,
 * deren Mandat das Abo künftig nutzt. Die Bestellung bleibt gesperrt, bis die Zahlung angelegt ist;
 * eine Abbuchung des Planers kann nicht dazwischenkommen.
 */
export async function payRenewalAction(token: string): Promise<PayState> {
  const h = await headers();
  const key = h.get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front || !/^[A-Za-z0-9_-]{20,64}$/.test(token))
    return { error: "Bestellung nicht gefunden." };
  const ip = clientIp(h.get("x-real-ip"));
  if (ip && takeToken(`renewal-pay:${ip}`, 20, Date.now(), HOUR) !== true) {
    return { error: "Zu viele Versuche. Bitte warte ein paar Minuten." };
  }
  const { tenantId, shopId } = front.shop;
  const origin = await shopOrigin();
  let outcome: { error: string } | { url: string | null };
  try {
    outcome = await withTenant(db, tenantId, async (tx) => {
      const found = await getOrderByToken(tx, shopId, token);
      const state = found ? await lockRenewalPayment(tx, found.id) : null;
      if (!state) return { error: "Bestellung nicht gefunden." };
      if (!canPayRenewal(state)) {
        return {
          error:
            state.order.status === "new"
              ? "Für diese Bestellung läuft gerade eine Zahlung. Bitte schau in ein paar Minuten noch einmal nach."
              : "Diese Bestellung ist nicht mehr offen.",
        };
      }
      const { order, contract } = state;
      const usable = mollieUsable(
        await getPaymentAccount(tx, "mollie"),
        front.shop.status === "live",
      );
      const account = usable ? await mollieAccount(tx) : null;
      if (!account) {
        return { error: "Online-Zahlung ist gerade nicht möglich. Bitte überweise den Betrag." };
      }
      // Abbuchung: neue erste Zahlung über den Mollie-Kunden – daraus wird das neue Mandat
      const customerId =
        contract.paymentMode === "charge"
          ? (contract.mollieCustomerId ??
            (await createMollieCustomer(account, {
              test: order.test,
              name: order.billingAddress.name,
              email: order.email,
            })))
          : null;
      const payment = await createMolliePayment(account, {
        customerId,
        test: order.test,
        orderId: order.id,
        number: order.number,
        total: order.total,
        shopName: front.shop.name,
        redirectUrl: `${origin}/zahlung/zurueck/${token}`,
        webhookUrl: publicWebhookUrl(origin),
      });
      await setOrderPayment(tx, order.id, { ref: payment.id, status: payment.status });
      return { url: payment.checkoutUrl };
    });
  } catch (error) {
    if (!(error instanceof MollieError)) throw error;
    console.error("[abo] Zahlungslink:", error.message);
    return {
      error: "Die Zahlung konnte nicht gestartet werden. Bitte versuche es später noch einmal.",
    };
  }
  if ("error" in outcome) return outcome;
  if (!outcome.url) return { error: "Die Zahlung konnte nicht gestartet werden." };
  redirect(outcome.url);
}
