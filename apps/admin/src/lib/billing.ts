import {
  applyPaypalState,
  billingTenants,
  BillingError,
  claimSwitch,
  closeShopForBilling,
  createPendingSubscription,
  endReplacedSubscription,
  enqueueBillingMail,
  pendingSwitches,
  PAYMENT_GRACE_DAYS,
  refundCents,
  releaseSwitch,
  setNoticesSent,
  tenantBilling,
  discardPendingSubscription,
  findSubscription,
  findSubscriptionByPaypalId,
  setSubscriptionPaypalId,
  subscriptionTenant,
  withTenant,
  type Billing,
  type AiRuns,
  type PlanId,
  type Subscription,
} from "@wawisys/db";
import { collectTariffInvoices, creditSwitchRefund } from "./billing-invoices";
import { db } from "./db";
import { env } from "./env";
import {
  cancelPaypalSubscription,
  createPaypalSubscription,
  getPaypalSubscription,
  lastCompletedPayment,
  lastPaymentReversed,
  paypalConfigured,
  refundPayment,
} from "./paypal";

/*
 * Abos abschließen, abgleichen, kündigen (Phase T). PayPal ist die Wahrheit: Rückkehradresse und
 * Webhook sagen nur „frag nach“ – gefragt wird mit getPaypalSubscription. Eine gefälschte
 * Rückkehr schaltet so nichts frei, ein verlorener Webhook wird beim nächsten Abgleich nachgeholt.
 */

export const TARIFF_PATH = "/einstellungen/tarif";

export type BillingResult = { ok: true; redirect: string } | { ok: false; error: string };

/** Abschluss starten: Zeile anlegen, Abo bei PayPal anlegen, Bestätigungsadresse zurückgeben */
export async function startSubscription(input: {
  tenantId: string;
  userId: string;
  plan: PlanId;
  billing: Billing;
  aiRuns?: AiRuns;
}): Promise<BillingResult> {
  if (!paypalConfigured()) {
    return { ok: false, error: "Die Abrechnung ist noch nicht eingerichtet." };
  }
  let row: Subscription;
  try {
    row = await withTenant(db, input.tenantId, (tx) =>
      createPendingSubscription(tx, input.tenantId, input),
    );
  } catch (error) {
    if (error instanceof BillingError) return { ok: false, error: error.message };
    throw error;
  }
  try {
    const { paypalId, approveUrl } = await createPaypalSubscription({
      subscriptionId: row.id,
      tenantId: input.tenantId,
      billing: input.billing,
      netCents: row.netCents,
      startTime: row.startsAt,
      returnUrl: `${env.APP_URL}/api/paypal/rueckkehr?abo=${row.id}`,
      cancelUrl: `${env.APP_URL}/api/paypal/rueckkehr?abo=${row.id}&abbruch=1`,
    });
    await withTenant(db, input.tenantId, (tx) => setSubscriptionPaypalId(tx, row.id, paypalId));
    return { ok: true, redirect: approveUrl };
  } catch (error) {
    await withTenant(db, input.tenantId, (tx) => discardPendingSubscription(tx, row.id));
    console.error("PayPal-Abo ließ sich nicht anlegen", {
      tenantId: input.tenantId,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return {
      ok: false,
      error:
        "PayPal hat den Abschluss nicht angenommen. Es wurde nichts abgebucht – bitte später noch einmal.",
    };
  }
}

/**
 * Stand bei PayPal holen und übernehmen. Die Firma wird gegengeprüft: Weicht die beim Anlegen
 * mitgegebene custom_id ab, gehört das Abo nicht zu dieser Zeile.
 */
async function sync(tenantId: string, row: Subscription): Promise<Subscription> {
  if (!row.paypalId) return row;
  const state = await getPaypalSubscription(row.paypalId);
  if (state.tenantId !== tenantId) {
    console.error("PayPal-Abo gehört laut PayPal zu einer anderen Firma", {
      subscriptionId: row.id,
    });
    return row;
  }
  // Rückbuchung oder Erstattung: sofort gesperrt (applyPaypalState setzt reversedAt) und bei
  // PayPal gekündigt, damit dort nicht weiter abgebucht wird – ein neues Abo bucht sonst doppelt
  let reversed: boolean | null = null;
  if (state.status !== "APPROVAL_PENDING" && state.status !== "APPROVED") {
    try {
      reversed = await lastPaymentReversed(row.paypalId, row.createdAt);
    } catch (error) {
      console.error("PayPal-Zahlungen ließen sich nicht abfragen", {
        subscriptionId: row.id,
        reason: error instanceof Error ? error.message : "unbekannt",
      });
    }
  }
  let status = state.status;
  if (reversed && (status === "ACTIVE" || status === "SUSPENDED")) {
    await cancelPaypalSubscription(row.paypalId, "Zahlung zurückgebucht");
    status = "CANCELLED";
  }
  const updated = await withTenant(db, tenantId, (tx) =>
    applyPaypalState(tx, row.id, { status, nextBilling: state.nextBilling, reversed }),
  );
  // Rechnungen (T3) dürfen den Abgleich nicht scheitern lassen – der stündliche Lauf holt sie nach
  await collectTariffInvoices(tenantId, updated).catch((error) =>
    console.error("Rechnungen zum Tarif ließen sich nicht anlegen", {
      subscriptionId: updated.id,
      reason: error instanceof Error ? error.message : "unbekannt",
    }),
  );
  if (updated.replacesId && updated.status === "active") {
    // Der Wechsel darf den Abgleich nicht scheitern lassen – der stündliche Lauf holt ihn nach
    await completeSwitch(tenantId, updated).catch((error) =>
      console.error("Tarifwechsel ließ sich nicht abschließen", {
        subscriptionId: updated.id,
        reason: error instanceof Error ? error.message : "unbekannt",
      }),
    );
  }
  return updated;
}

/**
 * Tarifwechsel abschließen, sobald das neue Abo bei PayPal aktiv ist (T2): Das alte wird bei
 * PayPal gekündigt. Beim Upgrade (neues Abo ohne startsAt) endet es sofort, und der nicht
 * genutzte Rest der letzten Zahlung wird erstattet (Len, 27.10.). Beim Downgrade läuft es bis
 * zum Ende des bezahlten Zeitraums, dann gilt das neue. Scheitert ein Schritt, wird der Wechsel
 * wieder freigegeben – Kündigung und Erstattung sind bei PayPal wiederholbar.
 */
async function completeSwitch(tenantId: string, row: Subscription): Promise<void> {
  const old = await withTenant(db, tenantId, (tx) => claimSwitch(tx, row.replacesId!));
  if (!old) return;
  try {
    if (old.paypalId && (old.status === "active" || old.status === "suspended")) {
      await cancelPaypalSubscription(old.paypalId, "Tarif gewechselt");
      // Nicht auf den Webhook warten: ohne ihn bliebe das alte Abo „aktiv“ und gälte unbegrenzt
      await withTenant(db, tenantId, (tx) =>
        applyPaypalState(tx, old.id, { status: "CANCELLED", nextBilling: null }),
      );
    }
    if (row.startsAt) return;
    const now = new Date();
    let refund: number | null = null;
    if (old.paypalId && old.paidUntil && old.paidUntil > now && !old.reversedAt) {
      const payment = await lastCompletedPayment(old.paypalId, old.createdAt);
      if (payment) {
        refund = refundCents(payment.grossCents, payment.time, old.paidUntil, now);
        if (refund > 0) {
          await refundPayment({
            saleId: payment.id,
            cents: refund,
            requestId: `wechsel-${old.id}`,
          });
          // Gutschrift über den erstatteten Rest (T3); scheitert sie, wiederholt der nächste Lauf
          // den ganzen Wechsel – Erstattung (gleiche requestId) und Gutschrift bleiben einmalig
          await creditSwitchRefund(tenantId, old, payment, refund, now);
        }
      }
    }
    await withTenant(db, tenantId, (tx) => endReplacedSubscription(tx, old.id, refund, now));
  } catch (error) {
    await withTenant(db, tenantId, (tx) => releaseSwitch(tx, old.id));
    throw error;
  }
}

const DAY_MS = 86_400_000;
const DEADLINE = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" });

/**
 * Stündlich aus dem Worker (T2): offene Wechsel nachholen, an offene Zahlungen erinnern
 * (Tag 1, 14, 25) und Shops ohne gültiges Abo schließen. Fehler einer Firma halten die übrigen
 * nicht auf.
 */
export async function runBillingChecks(now = new Date()): Promise<void> {
  for (const tenantId of await billingTenants(db)) {
    try {
      await checkTenant(tenantId, now);
    } catch (error) {
      console.error("[billing] Prüfung fehlgeschlagen", {
        tenantId,
        reason: error instanceof Error ? error.message : "unbekannt",
      });
    }
  }
}

async function checkTenant(tenantId: string, now: Date): Promise<void> {
  if (paypalConfigured()) {
    for (const row of await withTenant(db, tenantId, (tx) => pendingSwitches(tx))) {
      await completeSwitch(tenantId, row);
    }
    // Verlängerungen melden sich nicht immer per Webhook: Rechnungen zum laufenden Abo nachziehen
    const { current } = await withTenant(db, tenantId, (tx) => tenantBilling(tx, now));
    if (current) await collectTariffInvoices(tenantId, current);
  }
  await withTenant(db, tenantId, async (tx) => {
    const billing = await tenantBilling(tx, now);
    if (billing.internal) return;
    const current = billing.current;
    if (!current) {
      const last = billing.history[0];
      const unpaid = last && (last.status === "suspended" || last.reversedAt !== null);
      if (await closeShopForBilling(tx, tenantId, unpaid ? "payment" : "ended")) {
        console.log("[billing] Shop ohne gültiges Abo geschlossen", { tenantId });
      }
      return;
    }
    if (current.status !== "suspended" || !current.paymentFailedAt) return;
    const days = Math.floor((now.getTime() - current.paymentFailedAt.getTime()) / DAY_MS);
    const due = days >= 25 ? 3 : days >= 14 ? 2 : 1;
    if (current.noticesSent >= due) return;
    const deadline = new Date(current.paymentFailedAt.getTime() + PAYMENT_GRACE_DAYS * DAY_MS);
    await enqueueBillingMail(tx, tenantId, {
      template: "payment_failed",
      notice: due,
      deadline: DEADLINE.format(deadline),
    });
    await setNoticesSent(tx, current.id, due);
  });
}

/** Nach der Rückkehr von PayPal: nur Abos der eigenen Firma (die ID kommt aus der Adresse) */
export async function syncOwnSubscription(
  tenantId: string,
  subscriptionId: string,
): Promise<Subscription | null> {
  const row = await withTenant(db, tenantId, (tx) => findSubscription(tx, subscriptionId));
  return row ? sync(tenantId, row) : null;
}

/** Aus dem Webhook: Firma über die PayPal-Kennung finden; unbekannte Kennungen werden ignoriert */
export async function syncByPaypalId(paypalId: string): Promise<Subscription | null> {
  const tenantId = await subscriptionTenant(db, paypalId);
  if (!tenantId) return null;
  const row = await withTenant(db, tenantId, (tx) => findSubscriptionByPaypalId(tx, paypalId));
  return row ? sync(tenantId, row) : null;
}

/** Kündigen zum Ende des bezahlten Zeitraums – PayPal bucht danach nichts mehr ab */
export async function cancelSubscription(
  tenantId: string,
  subscriptionId: string,
): Promise<{ ok: true; until: Date | null } | { ok: false; error: string }> {
  const row = await withTenant(db, tenantId, (tx) => findSubscription(tx, subscriptionId));
  if (!row?.paypalId)
    return { ok: false, error: "Dieses Abo gibt es nicht. Bitte Seite neu laden." };
  try {
    await cancelPaypalSubscription(row.paypalId, "Gekündigt in wawisys");
    const synced = await sync(tenantId, row);
    return { ok: true, until: synced.paidUntil };
  } catch (error) {
    console.error("PayPal-Abo ließ sich nicht kündigen", {
      subscriptionId: row.id,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return {
      ok: false,
      error:
        "PayPal hat die Kündigung nicht bestätigt. Das Abo läuft weiter – bitte noch einmal versuchen oder im PayPal-Konto unter „Automatische Zahlungen“ kündigen.",
    };
  }
}

/** Wo der Händler seine automatischen Zahlungen bei PayPal verwaltet */
export function paypalAutopayUrl(): string {
  return env.PAYPAL_MODE === "live"
    ? "https://www.paypal.com/myaccount/autopay/"
    : "https://www.sandbox.paypal.com/myaccount/autopay/";
}
