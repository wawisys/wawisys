import {
  applyPaymentStatus,
  failRenewal,
  finishJob,
  applyBulk,
  lockRenewalPayment,
  MANDATE_AMOUNT,
  PortalError,
  MollieAuthError,
  pendingRenewalCharges,
  planRenewals,
  requeueCharge,
  setOrderPayment,
  subscriptionDueTenants,
  withTenant,
  eq,
  schema,
  type BulkAction,
  type ClaimedJob,
  type MollieAccess,
} from "@wawisys/db";
import { db } from "./db";
import {
  adminMollieAccess,
  chargeMollieMandate,
  MollieChargeRejected,
  molliePaymentStatus,
} from "./mollie";
import { shopUrl } from "./urls";
import { MollieRefundError, refundMolliePayment } from "./mollie";

/*
 * Verlängerungen von Kundenabos (Sprint S3) im Worker: stündlich planen (Erinnerungen,
 * Bestellungen), je Bestellung über das Mollie-Mandat abbuchen. Die Logik ohne Netz liegt in
 * packages/db/src/queries/subscription-renewals.ts.
 */

/** Größter Vorlauf der Erinnerung (Einstellungen → Abos: 0–14 Tage) */
const MAX_REMINDER_MS = 14 * 24 * 60 * 60 * 1000;

/** Webhook an die Storefront des Shops – lokal erreicht Mollie uns nicht */
function webhookUrl(slug: string): string | null {
  const origin = shopUrl(slug);
  const host = new URL(origin).hostname;
  return host === "localhost" || host.endsWith(".localhost") ? null : `${origin}/zahlung/mollie`;
}

async function access(tenantId: string): Promise<MollieAccess | null> {
  try {
    return await withTenant(db, tenantId, (tx) => adminMollieAccess(tx));
  } catch (error) {
    // Verbindung widerrufen oder Token ungültig: wie „nicht verbunden“
    if (error instanceof MollieAuthError) return null;
    throw error;
  }
}

/**
 * Abbuchung einer Verlängerung (Job `subscription_charge`). Alles in einer Transaktion mit
 * gesperrter Bestellung: Zahlt der Kunde gerade selbst (Zahlungslink) oder läuft ein zweiter Job,
 * wartet dieser und sieht danach die Zahlung – abgebucht wird nie doppelt. Der Idempotenz-Schlüssel
 * je Versuch schützt zusätzlich bei Mollie (Absturz nach dem Senden).
 */
export async function runSubscriptionCharge(job: ClaimedJob): Promise<void> {
  const orderId = String(job.payload.orderId ?? "");
  const tenantId = job.tenantId;
  const result = await withTenant(db, tenantId, async (tx) => {
    const data = await lockRenewalPayment(tx, orderId);
    // Schon bezahlt, storniert, Zahlung angelegt oder Versuch erst später: nichts tun
    if (
      !data ||
      data.order.status !== "new" ||
      data.order.paymentRef ||
      data.cycle.status !== "scheduled" ||
      data.cycle.retryAt
    ) {
      return { skipped: "Keine offene Abbuchung" };
    }
    const { order, contract, cycle } = data;
    if (!contract.mollieCustomerId || !contract.mollieMandateId) {
      await failRenewal(tx, tenantId, order, "Kein Mandat für die Abbuchung", new Date(), {
        final: true,
      });
      return { failed: "Kein Mandat" };
    }
    let mollie: MollieAccess | null;
    try {
      mollie = await adminMollieAccess(tx);
    } catch (error) {
      // Verbindung widerrufen oder Token ungültig: wie „nicht verbunden“
      if (!(error instanceof MollieAuthError)) throw error;
      mollie = null;
    }
    if (!mollie) {
      // Zählt als Fehlversuch – bis zum nächsten kann der Händler Mollie wieder verbinden
      await failRenewal(tx, tenantId, order, "Mollie ist nicht verbunden");
      return { failed: "Mollie nicht verbunden" };
    }
    const [shop] = await tx.select().from(schema.shops).where(eq(schema.shops.id, order.shopId));
    let payment;
    try {
      payment = await chargeMollieMandate(mollie, {
        idempotencyKey: `wawisys-renewal-${order.id}-${cycle.attempts}`,
        customerId: contract.mollieCustomerId,
        mandateId: contract.mollieMandateId,
        total: order.total,
        description: `${shop?.name ?? "Abo"} – Abo ${contract.number}, Bestellung ${order.number}`,
        orderId: order.id,
        test: order.test,
        webhookUrl: shop ? webhookUrl(shop.slug) : null,
      });
    } catch (error) {
      if (!(error instanceof MollieChargeRejected)) {
        // Netz oder Mollie gestört: Job scheitert, der Planer reiht die Bestellung später neu ein
        throw error;
      }
      await failRenewal(tx, tenantId, order, `Mollie: ${error.message}`);
      return { failed: error.message };
    }
    await setOrderPayment(tx, order.id, { ref: payment.id, status: payment.status });
    // Karte und PayPal sind oft sofort entschieden; Lastschrift meldet sich Tage später
    await applyPaymentStatus(tx, tenantId, order.id, payment.status);
    return { payment: payment.id, status: payment.status };
  });
  await withTenant(db, tenantId, (tx) => finishJob(tx, job.id, { status: "done", result }));
}

export interface PlannerSummary {
  tenants: number;
  reminders: number;
  charges: number;
  invoices: number;
  skipped: number;
  retries: number;
  paymentReminders: number;
  synced: number;
}

/**
 * Stündlicher Lauf über alle Firmen mit fälligen Abos: planen, liegengebliebene Abbuchungen neu
 * einreihen, und den Status von Abbuchungen ohne Webhook bei Mollie abfragen.
 */
export async function runSubscriptionPlanner(now = new Date()): Promise<PlannerSummary> {
  const summary: PlannerSummary = {
    tenants: 0,
    reminders: 0,
    charges: 0,
    invoices: 0,
    skipped: 0,
    retries: 0,
    paymentReminders: 0,
    synced: 0,
  };
  const tenants = await subscriptionDueTenants(db, now, new Date(now.getTime() + MAX_REMINDER_MS));
  for (const tenantId of tenants) {
    summary.tenants++;
    try {
      const result = await withTenant(db, tenantId, (tx) => planRenewals(tx, tenantId, now));
      summary.reminders += result.reminders;
      summary.charges += result.charges.length;
      summary.invoices += result.invoices.length;
      summary.skipped += result.skipped;
      summary.retries += result.retries.length;
      summary.paymentReminders += result.paymentReminders;

      const pending = await withTenant(db, tenantId, (tx) => pendingRenewalCharges(tx, now));
      const mollie = pending.some((p) => p.paymentRef) ? await access(tenantId) : null;
      for (const charge of pending) {
        if (!charge.paymentRef) {
          await withTenant(db, tenantId, (tx) => requeueCharge(tx, tenantId, charge.orderId));
          continue;
        }
        if (!mollie) continue;
        const status = await molliePaymentStatus(mollie, charge.paymentRef, charge.test);
        if (!status) continue;
        await withTenant(db, tenantId, async (tx) => {
          await setOrderPayment(tx, charge.orderId, { ref: charge.paymentRef!, status });
          await applyPaymentStatus(tx, tenantId, charge.orderId, status);
        });
        summary.synced++;
      }
    } catch (error) {
      // Eine Firma mit Problem hält die anderen nicht auf
      console.error(
        `[abos] Planer für ${tenantId} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return summary;
}

/**
 * Kleinstbetrag zurückerstatten, nachdem der Kunde im Portal seine Zahlungsart geändert hat
 * (Job `subscription_mandate_refund`, Sprint S4). Scheitert die Erstattung, bleibt der Job
 * „fehlgeschlagen“ mit Grund – der Händler sieht es im Mollie-Dashboard.
 */
export async function runMandateRefund(job: ClaimedJob): Promise<void> {
  const { paymentRef, contractNumber, test, description } = job.payload as {
    paymentRef: string;
    contractNumber: number;
    test: boolean;
    /** Gratis-Probezeit (S7): Bestellung statt Abo im Verwendungszweck */
    description?: string;
  };
  const result = await withTenant(db, job.tenantId, async (tx) => {
    try {
      const refund = await refundMolliePayment(tx, {
        ref: paymentRef,
        total: MANDATE_AMOUNT,
        number: contractNumber,
        test,
        description: description ?? `Abo ${contractNumber}: Zahlungsart bestätigt`,
      });
      return { status: "done" as const, result: { refund } };
    } catch (error) {
      if (!(error instanceof MollieRefundError)) throw error;
      return { status: "failed" as const, error: error.message };
    }
  });
  await withTenant(db, job.tenantId, (tx) => finishJob(tx, job.id, result));
}

/**
 * Massenaktion (Job `subscription_bulk`, Sprint S5): je Abo eine eigene Transaktion – ein Abo,
 * das nicht passt, hält die anderen nicht auf. Ergebnis mit Zahl und Gründen im Job.
 */
export async function runSubscriptionBulk(job: ClaimedJob): Promise<void> {
  const { ids, bulk, userId } = job.payload as { ids: string[]; bulk: BulkAction; userId: string };
  let done = 0;
  const failed: { id: string; error: string }[] = [];
  for (const id of ids) {
    try {
      await withTenant(db, job.tenantId, (tx) => applyBulk(tx, job.tenantId, id, bulk, userId));
      done++;
    } catch (error) {
      if (!(error instanceof PortalError)) throw error;
      failed.push({ id, error: error.message });
    }
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, { status: "done", result: { done, failed } }),
  );
}
