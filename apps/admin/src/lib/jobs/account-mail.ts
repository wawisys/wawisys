import {
  ACCOUNT_LINK_MAIL,
  finishJob,
  schema,
  sql,
  eq,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Anmeldelink fürs Kundenkonto im Shop (Sprint C11): zum Anlegen des Kontos, bei vergessenem
 * Passwort oder statt Passwort. Der Link steht nur im Job, bis die Mail raus ist – danach wird er
 * aus dem Job gelöscht; in der Datenbank bleibt nur sein Hash.
 */

export const isAccountMail = (payload: Record<string, unknown>) =>
  payload.template === ACCOUNT_LINK_MAIL;

export function accountLinkMail(shop: { name: string }, url: string) {
  return {
    subject: `Dein Link zum Kundenkonto bei ${shop.name}`,
    ...render(
      "Dein Kundenkonto",
      [
        `Mit diesem Link meldest du dich bei ${shop.name} an. Danach legst du dein Passwort fest – oder setzt ein neues, wenn du es vergessen hast. Der Link gilt 30 Minuten und nur einmal.`,
        "Hast du den Link nicht angefordert, kannst du diese Mail einfach ignorieren – ohne den Link passiert nichts.",
      ],
      [],
      { label: "Zum Kundenkonto", url },
    ),
  };
}

export async function sendAccountMail(job: ClaimedJob): Promise<void> {
  const { email, token } = job.payload as { email: string; token?: string };
  const data = await withTenant(db, job.tenantId, async (tx) => ({
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  if (token && data.shop) {
    await sendMail({
      to: email,
      fromName: data.shop.name,
      replyTo: data.company?.email ?? undefined,
      ...accountLinkMail(data.shop, `${shopUrl(data.shop.slug)}/konto/link/${token}`),
    });
  }
  await withTenant(db, job.tenantId, async (tx) => {
    await tx
      .update(schema.jobs)
      .set({ payload: sql`${schema.jobs.payload} - 'token'` })
      .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: "done",
      result: token ? { template: ACCOUNT_LINK_MAIL } : { skipped: "ohne Link" },
    });
  });
}
