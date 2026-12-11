import {
  eq,
  finishJob,
  newsletterMailContext,
  NEWSLETTER_CONFIRM_DAYS,
  schema,
  sql,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { isUndeliverable } from "../mail-rules";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Bestätigungs-Mail der Newsletter-Anmeldung (W4, Double-Opt-in). Der Link steht nur im Job und in
 * der Mail; nach dem Versand wird er aus dem Job gelöscht. Der Text ist fest: Er ist Teil des
 * Einwilligungsnachweises und soll nicht zur Werbung werden (keine Angebote vor der Bestätigung).
 */
export async function sendNewsletterMail(job: ClaimedJob): Promise<void> {
  const { subscriberId, token } = job.payload as { subscriberId: string; token?: string };
  const { subscriber, shop, company } = await withTenant(db, job.tenantId, async (tx) => ({
    subscriber: await newsletterMailContext(tx, subscriberId),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  const send = Boolean(subscriber && shop && token && !isUndeliverable(subscriber.email));
  if (send && subscriber && shop && token) {
    const base = shopUrl(shop.slug);
    await sendMail({
      to: subscriber.email,
      fromName: shop.name,
      replyTo: company?.email ?? undefined,
      subject: `Bitte bestätige deine Anmeldung zum Newsletter von ${shop.name}`,
      ...render(
        "Newsletter-Anmeldung bestätigen",
        [
          `Du hast dich mit dieser Adresse für den Newsletter von ${shop.name} angemeldet. Bitte bestätige das mit dem Knopf – erst dann bekommst du den Newsletter. Der Link gilt ${NEWSLETTER_CONFIRM_DAYS} Tage.`,
          "Hast du dich nicht angemeldet, ignoriere diese Mail einfach. Ohne Bestätigung schicken wir dir nichts weiter, und die Adresse wird nach 30 Tagen gelöscht.",
          `Abmelden kannst du dich jederzeit über den Link am Ende jedes Newsletters oder hier: ${base}/newsletter/abmelden/${subscriber.unsubscribeToken}`,
        ],
        [],
        { label: "Anmeldung bestätigen", url: `${base}/newsletter/bestaetigen/${token}` },
      ),
    });
  }
  await withTenant(db, job.tenantId, async (tx) => {
    await tx
      .update(schema.jobs)
      .set({ payload: sql`${schema.jobs.payload} - 'token'` })
      .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: "done",
      result: send
        ? { template: "newsletter_confirm" }
        : { skipped: subscriber ? "Adresse nicht zustellbar" : "nicht mehr unbestätigt" },
    });
  });
}
