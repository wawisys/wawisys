import {
  finishJob,
  finishNewsletterCampaignIfDone,
  markNewsletterDelivery,
  nextNewsletterDeliveries,
  scheduleNewsletterSend,
  schema,
  withTenant,
  type ClaimedJob,
} from "@wawisys/db";
import { db } from "../db";
import { env } from "../env";
import { sendMail } from "../mail";
import { isUndeliverable } from "../mail-rules";
import { renderNewsletterMail } from "../newsletter-render";
import { shopUrl } from "../urls";

/*
 * Newsletter versenden (W4, Schritt 2): je Job eine Portion, dann plant sich der Versand selbst
 * neu ein. Die Drosselung gilt im Worker-Prozess für alle Firmen zusammen (NEWSLETTER_PER_MINUTE),
 * damit Massenversand den gemeinsamen SMTP-Zugang nicht überlastet.
 */

const MINUTE = 60_000;
const MAX_BATCH = 50;
const sentAt: number[] = [];

/** Freie Sendungen in der laufenden Minute */
export function newsletterBudget(now = Date.now(), perMinute = env.NEWSLETTER_PER_MINUTE): number {
  while (sentAt.length && now - sentAt[0]! >= MINUTE) sentAt.shift();
  return Math.max(0, perMinute - sentAt.length);
}

/** Wann ist wieder Platz? */
const nextSlot = (now = Date.now()) => new Date((sentAt[0] ?? now) + MINUTE + 50);

export async function sendNewsletterBatch(job: ClaimedJob): Promise<void> {
  const { campaignId } = job.payload as { campaignId: string };
  const budget = newsletterBudget();
  const finish = (result: Record<string, unknown>) =>
    withTenant(db, job.tenantId, (tx) => finishJob(tx, job.id, { status: "done", result }));

  if (budget === 0) {
    await withTenant(db, job.tenantId, (tx) =>
      scheduleNewsletterSend(tx, job.tenantId, campaignId, nextSlot()),
    );
    return finish({ waiting: "Drosselung" });
  }

  const { campaign, deliveries, shop, company } = await withTenant(
    db,
    job.tenantId,
    async (tx) => ({
      ...(await nextNewsletterDeliveries(tx, campaignId, Math.min(budget, MAX_BATCH))),
      shop: (await tx.select().from(schema.shops).limit(1))[0],
      company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
    }),
  );
  if (!campaign || campaign.status !== "sending" || !shop)
    return finish({ skipped: "nicht im Versand" });

  const base = shopUrl(shop.slug);
  let sent = 0;
  for (const d of deliveries) {
    let result: Parameters<typeof markNewsletterDelivery>[2];
    if (!d.unsubscribeToken) result = { skipped: "abgemeldet" };
    else if (isUndeliverable(d.email)) result = { skipped: "Adresse nicht zustellbar" };
    else {
      const mail = renderNewsletterMail({
        shop: { name: shop.name, url: base },
        company,
        campaign,
        unsubscribeUrl: `${base}/newsletter/abmelden/${d.unsubscribeToken}`,
      });
      sentAt.push(Date.now());
      try {
        await sendMail({
          to: d.email,
          fromName: shop.name,
          replyTo: company?.email ?? undefined,
          channel: "newsletter",
          headers: {
            // RFC 8058: Abmelden mit einem Klick direkt im Postfach
            "List-Unsubscribe": `<${base}/newsletter/abmelden-sofort/${d.unsubscribeToken}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
          ...mail,
        });
        result = { ok: true };
        sent++;
      } catch (error) {
        result = { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }
    await withTenant(db, job.tenantId, (tx) => markNewsletterDelivery(tx, d, result));
  }

  const remaining = await withTenant(db, job.tenantId, async (tx) => {
    const open = await finishNewsletterCampaignIfDone(tx, campaignId);
    if (open > 0)
      await scheduleNewsletterSend(
        tx,
        job.tenantId,
        campaignId,
        newsletterBudget() > 0 ? new Date() : nextSlot(),
      );
    return open;
  });
  if (remaining === 0) console.log(`[jobs] Newsletter ${campaignId} fertig versendet`);
  return finish({ sent, batch: deliveries.length, remaining });
}
