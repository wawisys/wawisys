import { finishJob, getOrderMailContext, withTenant, type ClaimedJob } from "@wawisys/db";
import { db } from "../db";
import { issueInvoice } from "../invoices";
import { sendShippedMail, type MailAttachment } from "./order-mail";

/**
 * Nach dem Versand: Rechnung erstellen und mit der Versandmail schicken. Scheitert die Rechnung
 * (meist: Pflichtangaben im Firmenprofil fehlen), geht die Versandmail trotzdem raus; die
 * Rechnung lässt sich auf der Bestellseite nachholen.
 */
export async function runInvoiceJob(job: ClaimedJob): Promise<void> {
  const { orderId, sendShippedMail: mail } = job.payload as {
    orderId: string;
    sendShippedMail?: boolean;
  };
  let attachment: MailAttachment | undefined;
  let invoiceNumber: string | null = null;
  let invoiceError: string | null = null;
  const ctx = await withTenant(db, job.tenantId, (tx) => getOrderMailContext(tx, orderId));
  // Prepaid-Lieferung (S7): bezahlt und berechnet mit der Bestellung des Blocks – keine Rechnung
  const prepaid = ctx?.order.paymentProvider === "prepaid";
  if (!prepaid)
    try {
      const { invoice, pdf } = await issueInvoice(job.tenantId, orderId);
      invoiceNumber = invoice.displayNumber;
      attachment = {
        filename: `Rechnung-${invoice.displayNumber}.pdf`,
        content: pdf,
        contentType: "application/pdf",
      };
    } catch (error) {
      invoiceError = error instanceof Error ? error.message : String(error);
      console.error(`[jobs] Rechnung zu ${orderId}:`, invoiceError);
    }
  if (mail && ctx) await sendShippedMail(ctx, attachment);
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: prepaid
        ? { invoice: null, reason: "Prepaid" }
        : invoiceNumber
          ? { invoice: invoiceNumber }
          : { invoiceError },
    }),
  );
}
