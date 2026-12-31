import {
  campaignById,
  eq,
  finishJob,
  finishNewsletterCampaignIfDone,
  getMailServer,
  markNewsletterDelivery,
  marketingSentLastHour,
  nextNewsletterDeliveries,
  OFFER_MAIL_MAX_FAILURES,
  offerContentFor,
  weekCompanions,
  offerMailFor,
  scheduleNewsletterSend,
  schema,
  stopOfferMail,
  withTenant,
  type ClaimedJob,
  type MailServer,
} from "@wawisys/db";
import { allowedRecipient } from "@wawisys/db/mail-server";
import { db } from "../db";
import { env } from "../env";
import { sendMail, type Mail } from "../mail";
import { isUndeliverable } from "../mail-rules";
import { withServer } from "../mail-server";
import { renderNewsletterMail } from "../newsletter-render";
import { shopUrl } from "../urls";

/*
 * Newsletter versenden (W4, Schritt 2): je Job eine Portion, dann plant sich der Versand selbst
 * neu ein. Ohne eigenen Mailserver gilt die Drosselung im Worker-Prozess für alle Firmen zusammen
 * (NEWSLETTER_PER_MINUTE), damit Massenversand den gemeinsamen SMTP-Zugang nicht überlastet.
 *
 * Eigener Mailserver (KI Automat Sprint 5): Ist er geprüft, gehen Newsletter und Angebotsmails
 * darüber, gedrosselt auf „Mails je Stunde“ der Firma. Die Angebotsmail rechnet Preis und Text bei
 * jeder Portion aus dem Angebot von heute und stoppt, sobald das Angebot vorbei ist, der Automat
 * angehalten wurde, der Server nicht mehr geprüft ist oder zu viele Mails scheitern.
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
/** Eigener Server: Stundenlimit erreicht → in fünf Minuten wieder schauen */
const laterOwn = () => new Date(Date.now() + 5 * MINUTE);

type Send = (mail: Omit<Mail, "fromName" | "channel">) => Promise<void>;

export async function sendNewsletterBatch(job: ClaimedJob): Promise<void> {
  const { campaignId } = job.payload as { campaignId: string };
  const finish = (result: Record<string, unknown>) =>
    withTenant(db, job.tenantId, (tx) => finishJob(tx, job.id, { status: "done", result }));
  const stop = async (reason: string) => {
    await withTenant(db, job.tenantId, (tx) => stopOfferMail(tx, job.tenantId, campaignId, reason));
    return finish({ stopped: reason });
  };

  // Was gilt für diese Aussendung? (eigener Server, Angebot, Stundenbudget)
  const setup = await withTenant(db, job.tenantId, async (tx) => {
    const server = await getMailServer(tx);
    const own: MailServer | null = server?.verifiedAt ? server : null;
    const [head] = await tx
      .select({ automationCampaignId: schema.newsletterCampaigns.automationCampaignId })
      .from(schema.newsletterCampaigns)
      .where(eq(schema.newsletterCampaigns.id, campaignId));
    const offerId = head?.automationCampaignId ?? null;
    const offer = offerId ? await campaignById(tx, offerId) : null;
    const paused = offer
      ? !!(
          await tx
            .select({ pausedAt: schema.automations.pausedAt })
            .from(schema.automations)
            .where(eq(schema.automations.id, offer.automationId))
        )[0]?.pausedAt
      : false;
    const used = own ? await marketingSentLastHour(tx) : 0;
    // Weitere laufende Angebote derselben Woche stehen mit in der Mail (Sprint M15)
    const companions = offer ? await weekCompanions(tx, offer) : [];
    return { own, offerId, offer, paused, used, companions };
  });
  const { own, offerId, offer, companions } = setup;

  if (offerId) {
    if (!own) return stop("Eigener Mailserver nicht (mehr) geprüft");
    if (setup.paused) return stop("Alles angehalten");
    if (!offer?.live) return stop("Angebot vorbei (ausverkauft oder beendet)");
  }

  const budget = own ? Math.max(0, own.perHour - setup.used) : newsletterBudget();
  if (budget === 0) {
    await withTenant(db, job.tenantId, (tx) =>
      scheduleNewsletterSend(tx, job.tenantId, campaignId, own ? laterOwn() : nextSlot()),
    );
    return finish({ waiting: own ? "Stundenlimit des Mailservers" : "Drosselung" });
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
  // Angebotsmail: Inhalt aus dem Angebot von heute (Preis der aktuellen Stufe)
  const content = offer
    ? offerContentFor(offer, companions)
    : {
        subject: campaign.subject,
        preheader: campaign.preheader,
        body: campaign.body,
        ctaLabel: campaign.ctaLabel,
        ctaHref: campaign.ctaHref,
      };

  const run = async (send: Send) => {
    let sent = 0;
    for (const d of deliveries) {
      let result: Parameters<typeof markNewsletterDelivery>[2];
      if (!d.unsubscribeToken) result = { skipped: "abgemeldet" };
      else if (isUndeliverable(d.email)) result = { skipped: "Adresse nicht zustellbar" };
      else if (
        offer &&
        !allowedRecipient(d.email, env.MAIL_ALLOWLIST, env.NODE_ENV === "production")
      )
        result = { skipped: "keine freigegebene Testadresse (nicht Produktion)" };
      else {
        const unsubscribe = `${base}/newsletter/abmelden/${d.unsubscribeToken}`;
        const mail = renderNewsletterMail({
          shop: { name: shop.name, url: base },
          company,
          campaign: content,
          unsubscribeUrl: unsubscribe,
        });
        if (!own) sentAt.push(Date.now());
        try {
          await send({
            to: d.email,
            replyTo: company?.email ?? undefined,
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
    return sent;
  };

  let sent: number;
  try {
    sent = own
      ? await withServer(own, run)
      : await run((mail) => sendMail({ ...mail, fromName: shop.name, channel: "newsletter" }));
  } catch (error) {
    // Server nicht erreichbar: später erneut, Empfänger bleiben offen
    console.error(
      `[jobs] Newsletter ${campaignId}: Mailserver nicht erreichbar:`,
      error instanceof Error ? error.message : error,
    );
    await withTenant(db, job.tenantId, (tx) =>
      scheduleNewsletterSend(tx, job.tenantId, campaignId, laterOwn()),
    );
    return finish({ waiting: "Mailserver nicht erreichbar" });
  }

  // Angebotsmail: zu viele Fehler → stoppen statt weiter das Postfach zu riskieren
  if (offerId) {
    const stats = await withTenant(
      db,
      job.tenantId,
      async (tx) => (await offerMailFor(tx, offerId))?.stats,
    );
    if (
      stats &&
      stats.failed >= OFFER_MAIL_MAX_FAILURES &&
      stats.failed > 0.2 * (stats.sent + stats.failed)
    )
      return stop(`Zu viele Fehler (${stats.failed} nicht zustellbar)`);
  }

  const remaining = await withTenant(db, job.tenantId, async (tx) => {
    const open = await finishNewsletterCampaignIfDone(tx, campaignId);
    if (open > 0)
      await scheduleNewsletterSend(
        tx,
        job.tenantId,
        campaignId,
        own || newsletterBudget() > 0 ? new Date() : nextSlot(),
      );
    return open;
  });
  if (remaining === 0) console.log(`[jobs] Newsletter ${campaignId} fertig versendet`);
  return finish({ sent, batch: deliveries.length, remaining });
}
