import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  recordTariffPayment,
  recordTariffRefund,
  withTenant,
  type BillingInvoice,
  type BillingSeller,
  type Subscription,
} from "@wawisys/db";
import { OPERATOR } from "@wawisys/legal";
import { resolveInside } from "@wawisys/media";
import { db } from "./db";
import { renderInvoicePdf } from "./invoice-pdf";
import { listSubscriptionTransactions, paypalConfigured } from "./paypal";
import { STORAGE_ROOT } from "./storage";

/*
 * Rechnungen von wawisys an die Händler (Sprint T3). Aussteller ist der Betreiber aus
 * @wawisys/legal – dieselben Angaben wie im Impressum. Die Zahlungen holt der Abgleich bei PayPal
 * (Webhook, Rückkehr, stündlicher Lauf); jede abgeschlossene Zahlung ergibt eine Rechnung, eine
 * volle Erstattung oder Rückbuchung eine Gutschrift. Den Rest beim Upgrade schreibt der
 * Tarifwechsel selbst gut (billing.ts), weil nur er den Betrag kennt.
 */

export const BILLING_SELLER: BillingSeller = {
  name: OPERATOR.name,
  street: OPERATOR.anschrift[0],
  postalCode: OPERATOR.anschrift[1].split(" ")[0]!,
  city: OPERATOR.anschrift[1].split(" ").slice(1).join(" "),
  country: "DE",
  email: OPERATOR.kontakt,
  phone: null,
  vatId: OPERATOR.ustId,
  taxNumber: null,
  bankAccountHolder: null,
  iban: null,
  bic: null,
  register: [
    `${OPERATOR.registergericht}, ${OPERATOR.registernummer}`,
    `Geschäftsführer: ${OPERATOR.geschaeftsfuehrer}`,
  ],
};

/** Zahlungen, die einmal eingegangen sind – auch wenn sie später (teilweise) erstattet wurden */
const PAID = new Set(["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED", "REVERSED"]);
const FULLY_RETURNED: Record<string, string> = {
  REFUNDED: "Erstattung über PayPal",
  REVERSED: "Rückbuchung bei PayPal",
};

/**
 * Rechnungen und Gutschriften zu allen Zahlungen eines Abos nachziehen. Wiederholbar: was es
 * schon gibt, bleibt, wie es ist.
 */
export async function collectTariffInvoices(
  tenantId: string,
  subscription: Pick<Subscription, "id" | "plan" | "billing" | "paypalId" | "createdAt">,
): Promise<number> {
  if (!paypalConfigured() || !subscription.paypalId) return 0;
  // Einen Tag Puffer: PayPal stempelt die erste Zahlung manchmal vor dem Anlegen bei uns
  const since = new Date(subscription.createdAt.getTime() - 86_400_000);
  const transactions = await listSubscriptionTransactions(subscription.paypalId, since);
  let created = 0;
  for (const t of transactions) {
    if (!PAID.has(t.status)) continue;
    await withTenant(db, tenantId, async (tx) => {
      const invoice = await recordTariffPayment(tx, {
        tenantId,
        subscription,
        transactionId: t.id,
        grossCents: t.grossCents,
        paidAt: t.time,
        seller: BILLING_SELLER,
      });
      if (invoice) created++;
      const reason = FULLY_RETURNED[t.status];
      if (reason) {
        const credit = await recordTariffRefund(tx, {
          tenantId,
          transactionId: t.id,
          key: `rueckbuchung-${t.id}`,
          grossCents: null,
          refundedAt: new Date(),
          reason,
        });
        if (credit) created++;
      }
    });
  }
  return created;
}

/** Beim Upgrade (T2): Rechnung zur letzten Zahlung sicherstellen, dann den Rest gutschreiben */
export async function creditSwitchRefund(
  tenantId: string,
  old: Pick<Subscription, "id" | "plan" | "billing" | "paypalId">,
  payment: { id: string; grossCents: number; time: Date },
  refundCents: number,
  now = new Date(),
): Promise<void> {
  await withTenant(db, tenantId, async (tx) => {
    await recordTariffPayment(tx, {
      tenantId,
      subscription: old,
      transactionId: payment.id,
      grossCents: payment.grossCents,
      paidAt: payment.time,
      seller: BILLING_SELLER,
    });
    await recordTariffRefund(tx, {
      tenantId,
      transactionId: payment.id,
      key: `wechsel-${old.id}`,
      grossCents: refundCents,
      refundedAt: now,
      reason: "Tarifwechsel – nicht genutzter Rest",
    });
  });
}

function absolute(invoice: BillingInvoice): string {
  const target = resolveInside(STORAGE_ROOT, invoice.filePath);
  if (!target) throw new Error(`Ungültiger Rechnungspfad ${invoice.filePath}`);
  return target;
}

/** PDF des Belegs (mit E-Rechnung); beim ersten Abruf erzeugt und abgelegt, danach unverändert */
export async function billingInvoicePdf(invoice: BillingInvoice): Promise<Uint8Array> {
  const file = absolute(invoice);
  try {
    return new Uint8Array(await readFile(file));
  } catch {
    const pdf = await renderInvoicePdf({
      displayNumber: invoice.displayNumber,
      issuedAt: invoice.issuedAt,
      test: false,
      data: invoice.data,
    });
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, pdf, { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    return pdf;
  }
}

export const billingInvoiceFileName = (invoice: BillingInvoice) =>
  `${invoice.kind === "credit" ? "Gutschrift" : "Rechnung"}-${invoice.displayNumber}.pdf`;
