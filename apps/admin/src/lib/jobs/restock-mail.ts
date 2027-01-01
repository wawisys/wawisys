import {
  eq,
  finishJob,
  finishRestockAlert,
  queueRestockMails,
  restockAlertTenants,
  restockMailContext,
  resumeRestockAlert,
  schema,
  sql,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { sendMail } from "../mail";
import { shopUrl } from "../urls";
import { render } from "./order-mail";

/*
 * Mail „Wieder da“ (Sprint C15): Bestätigungslink und – sobald wieder Ware da ist – genau eine
 * Nachricht. Danach ist der Eintrag samt Adresse gelöscht. Der Klartext des Links steht nur im Job,
 * solange die Bestätigungsmail nicht raus ist.
 */

/** Alle Firmen mit wartenden Einträgen: Wo ist wieder etwas da? */
export async function runRestockAlerts(): Promise<number> {
  let queued = 0;
  for (const tenantId of await restockAlertTenants(db)) {
    try {
      queued += await withTenant(db, tenantId, (tx) => queueRestockMails(tx, tenantId));
    } catch (error) {
      // Eine Firma hält die anderen nicht auf
      console.error(
        `[jobs] „Wieder da“ für ${tenantId} fehlgeschlagen:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return queued;
}

export async function sendRestockMail(job: ClaimedJob): Promise<void> {
  const template = String(job.payload.template);
  const alertId = String(job.payload.alertId);
  const token = typeof job.payload.token === "string" ? job.payload.token : null;
  const { alert, shop, company } = await withTenant(db, job.tenantId, async (tx) => ({
    alert: await restockMailContext(tx, alertId),
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
  }));
  let sent = false;
  let soldOutAgain = false;
  if (alert && shop) {
    const base = shopUrl(shop.slug);
    const fromShop = { fromName: shop.name, replyTo: company?.email ?? undefined };
    if (template === "restock_confirm" && token && !alert.confirmed) {
      await sendMail({
        to: alert.email,
        ...fromShop,
        subject: `Bitte bestätigen: Bescheid, wenn „${alert.title}“ wieder da ist`,
        ...render(
          "Sollen wir dir Bescheid geben?",
          [
            `Du möchtest eine Mail bekommen, sobald „${alert.title}“ bei ${shop.name} wieder da ist. Bitte bestätige das über den Knopf. Der Link gilt 7 Tage.`,
            "Über denselben Link kannst du dich später auch wieder austragen.",
            "Hast du dich nicht eingetragen, kannst du diese Mail einfach ignorieren – dann passiert nichts.",
          ],
          [],
          { label: "Bestätigen", url: `${base}/wieder-da/${token}` },
        ),
      });
      sent = true;
    }
    if (template === "restock_available" && alert.confirmed) {
      soldOutAgain = alert.stock <= 0 || !alert.active;
      if (!soldOutAgain) {
        await sendMail({
          to: alert.email,
          ...fromShop,
          subject: `Wieder da: ${alert.title}`,
          ...render(
            "Wieder da",
            [
              `„${alert.title}“ ist bei ${shop.name} wieder lieferbar – solange der Vorrat reicht.`,
              "Das war die einzige Mail dazu. Deine Adresse haben wir aus der Warteliste gelöscht.",
            ],
            [],
            { label: "Zum Artikel", url: `${base}${alert.path}` },
          ),
        });
        sent = true;
      }
    }
  }
  await withTenant(db, job.tenantId, async (tx) => {
    if (token)
      await tx
        .update(schema.jobs)
        .set({ payload: sql`${schema.jobs.payload} - 'token'` })
        .where(eq(schema.jobs.id, job.id));
    if (soldOutAgain) await resumeRestockAlert(tx, alertId);
    else if (sent && template === "restock_available") await finishRestockAlert(tx, alertId);
    await finishJob(tx, job.id, {
      status: "done",
      result: sent ? { template } : { skipped: "nicht (mehr) zu senden" },
    });
  });
}
