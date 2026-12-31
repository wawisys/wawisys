import {
  CONTACT_MAIL,
  eq,
  finishJob,
  reviewNoticeRecipient,
  schema,
  withTenant,
  type ClaimedJob,
  type ContactMessage,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { render } from "./order-mail";

/*
 * Anfrage aus dem Kontaktformular (Sprint W9) an den Händler. „Antworten“ geht direkt an den
 * Kunden. An den Kunden selbst geht keine Mail – sonst ließe sich das Formular nutzen, um fremde
 * Adressen anzuschreiben.
 */

export async function sendContactMail(job: ClaimedJob): Promise<void> {
  const contact = job.payload.contact as ContactMessage | undefined;
  const { shop, merchant } = await withTenant(db, job.tenantId, async (tx) => ({
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    merchant: await reviewNoticeRecipient(tx),
  }));
  const sent = Boolean(contact && shop && merchant);
  if (contact && shop && merchant) {
    await sendMail({
      to: merchant,
      fromName: shop.name,
      replyTo: contact.email,
      subject: contact.topic
        ? `Neue Anfrage: ${contact.topic} (${contact.name})`
        : `Neue Anfrage von ${contact.name}`,
      ...render(
        "Neue Anfrage über das Kontaktformular",
        [contact.message, "Mit „Antworten“ schreibst du direkt an den Kunden."],
        [
          ["Name", contact.name],
          ["E-Mail", contact.email],
          ...(contact.topic ? [["Thema", contact.topic] as [string, string]] : []),
          ["Seite", contact.page],
        ],
      ),
    });
  }
  await withTenant(db, job.tenantId, async (tx) => {
    // Verschickt: Name, Adresse und Nachricht nicht länger in der Datenbank halten
    if (sent)
      await tx
        .update(schema.jobs)
        .set({ payload: { template: CONTACT_MAIL } })
        .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: sent ? "done" : "failed",
      result: { template: CONTACT_MAIL },
      error: sent
        ? null
        : "Kein Empfänger: Bitte unter Einstellungen → Firma eine E-Mail eintragen",
    });
  });
}
