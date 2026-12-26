import {
  BATCH_RECALL_MAIL,
  batchRecallMailContext,
  finishJob,
  reviewNoticeRecipient,
  schema,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { render } from "./order-mail";

/*
 * Rückruf einer Charge (Sprint M3): der Text des Händlers an die Adresse einer Bestellung, dazu
 * eine Kopie an die Firma. Absender ist der Shop, Antworten gehen an die Firmenadresse. Die
 * Adresse steht nicht im Job – sie kommt aus der Bestellung.
 */

export const isRecallMail = (payload: Record<string, unknown>) =>
  payload.template === BATCH_RECALL_MAIL;

export async function sendRecallMail(job: ClaimedJob): Promise<void> {
  const recallId = String(job.payload.recallId);
  const orderId = typeof job.payload.orderId === "string" ? job.payload.orderId : undefined;
  const copy = job.payload.copy === true;
  const { ctx, shop, company, merchant } = await withTenant(db, job.tenantId, async (tx) => ({
    ctx: await batchRecallMailContext(tx, recallId, orderId),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
    merchant: copy ? await reviewNoticeRecipient(tx) : null,
  }));
  const to = copy ? merchant : (ctx?.email ?? null);
  if (ctx && shop && to) {
    const paragraphs = ctx.recall.body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    await sendMail({
      to,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      subject: copy ? `Kopie: ${ctx.recall.subject}` : ctx.recall.subject,
      ...render(
        ctx.recall.subject,
        copy
          ? [
              `So ging der Rückruf an ${ctx.recall.recipients} ${ctx.recall.recipients === 1 ? "Adresse" : "Adressen"}${ctx.recall.marketplace > 0 ? ` – ${ctx.recall.marketplace} Marktplatz-Bestellungen schreibst du über eBay bzw. Amazon an` : ""}:`,
              ...paragraphs,
            ]
          : paragraphs,
        [],
      ),
    });
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: ctx && to ? { template: BATCH_RECALL_MAIL } : { skipped: "nicht (mehr) zu senden" },
    }),
  );
}
