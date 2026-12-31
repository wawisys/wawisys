import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { berlinParts, mondayOf, offerMailBundle, offerMailContent } from "../automation-rules.js";
import {
  automations,
  campaigns,
  automationRuns,
  jobs,
  newsletterCampaigns,
  newsletterDeliveries,
} from "../schema/index.js";
import { AutomationError, automationLogEntry } from "./automations.js";
import { campaignById, type CampaignView } from "./campaigns.js";
import { getMailServer } from "./mail-servers.js";
import { NEWSLETTER_LIMITS, NEWSLETTER_SEND_JOB } from "./newsletter.js";

/*
 * Angebotsmail des KI Automat (Sprint 5): eine Newsletter-Aussendung je Kampagne (eindeutig), über
 * den geprüften eigenen Mailserver des Händlers. Empfänger: bestätigt, nicht abgemeldet, ohne
 * endgültig gescheiterte Zustellung in den letzten 180 Tagen, und höchstens eine Angebotsmail je
 * Kalenderwoche. Vor jeder Mail prüft der Versand erneut (abgemeldet, Angebot vorbei, angehalten).
 */

export const OFFER_MAIL_FAILED_DAYS = 180;

/**
 * Inhalt der Angebotsmail einer Kampagne: Preis von heute, Bild aus dem Social-Format. Mit
 * `companions` (weitere laufende Angebote derselben Woche, Sprint M15) stehen alle in einer Mail.
 */
export function offerContentFor(campaign: CampaignView, companions: CampaignView[] = []) {
  const one = (c: CampaignView) => offerMailContent(c, c.images?.social?.jpg ?? null);
  return offerMailBundle(
    one(campaign),
    companions.map((c) => ({ content: one(c), remnant: c.kind === "remnant" })),
  );
}
/** Ab so vielen Fehlern und mehr als 20 % Fehlerquote stoppt der Versand */
export const OFFER_MAIL_MAX_FAILURES = 10;

/** Montag 0 Uhr (Berlin) der Woche von `now` als Datum */
const weekStart = (now: Date) => mondayOf(berlinParts(now).date);

/** Bedingung „darf eine Angebotsmail bekommen“ für die Abonnenten-Tabelle mit Alias s */
function eligible(now: Date) {
  return sql`s.status = 'subscribed'
    and not exists (
      select 1 from ${newsletterDeliveries} f
      join ${newsletterCampaigns} fc on fc.id = f.campaign_id
      where f.email = s.email and f.status = 'failed'
        and fc.started_at > now() - make_interval(days => ${OFFER_MAIL_FAILED_DAYS})
    )
    and not exists (
      select 1 from ${newsletterDeliveries} w
      join ${newsletterCampaigns} c on c.id = w.campaign_id
      where w.email = s.email and c.automation_campaign_id is not null
        and w.status in ('queued', 'sent')
        and (c.started_at at time zone 'Europe/Berlin')::date >= ${weekStart(now)}::date
    )`;
}

/** Wie viele bekämen die Angebotsmail jetzt? */
export async function offerMailRecipients(tx: Tx, now = new Date()): Promise<number> {
  const rows = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from newsletter_subscribers s where ${eligible(now)}`);
  return Number(rows[0]?.n ?? 0);
}

export type OfferMail = typeof newsletterCampaigns.$inferSelect & {
  stats: { queued: number; sent: number; failed: number; skipped: number };
};

/** Aussendung zur Kampagne (oder null), mit Zahlen */
export async function offerMailFor(tx: Tx, campaignId: string): Promise<OfferMail | null> {
  const [row] = await tx
    .select()
    .from(newsletterCampaigns)
    .where(eq(newsletterCampaigns.automationCampaignId, campaignId));
  if (!row) return null;
  const counts = await tx
    .select({ status: newsletterDeliveries.status, n: sql<number>`count(*)::int` })
    .from(newsletterDeliveries)
    .where(eq(newsletterDeliveries.campaignId, row.id))
    .groupBy(newsletterDeliveries.status);
  const stats = { queued: 0, sent: 0, failed: 0, skipped: 0 };
  for (const c of counts)
    if (c.status in stats) stats[c.status as keyof typeof stats] = Number(c.n);
  return { ...row, stats };
}

/** Letzte Fehler einer Aussendung (Versandprotokoll; nur Domain der Adresse) */
export async function offerMailFailures(
  tx: Tx,
  newsletterId: string,
  limit = 20,
): Promise<{ domain: string; status: string; error: string | null }[]> {
  const rows = await tx
    .select({
      email: newsletterDeliveries.email,
      status: newsletterDeliveries.status,
      error: newsletterDeliveries.error,
    })
    .from(newsletterDeliveries)
    .where(
      and(
        eq(newsletterDeliveries.campaignId, newsletterId),
        inArray(newsletterDeliveries.status, ["failed", "skipped"]),
        isNotNull(newsletterDeliveries.error),
      ),
    )
    .orderBy(desc(newsletterDeliveries.id))
    .limit(limit);
  return rows.map((r) => ({
    domain: r.email.split("@").pop() ?? "?",
    status: r.status,
    error: r.error,
  }));
}

/**
 * Angebotsmail starten: nur für eine Kampagne, die im Shop live ist, und mit geprüftem eigenen
 * Mailserver. `content` ist der Stand beim Start (für die Newsletter-Liste); der Versand rechnet
 * Preis und Text bei jeder Mail neu. Gibt die Zahl der Empfänger zurück.
 */
export async function startOfferMail(
  tx: Tx,
  tenantId: string,
  campaignId: string,
  content: { subject: string; preheader: string; body: string; ctaLabel: string; ctaHref: string },
  userId: string | null,
  now = new Date(),
): Promise<number> {
  const view = await campaignById(tx, campaignId, berlinParts(now).date);
  if (!view) throw new AutomationError("Banner nicht gefunden.");
  if (!view.live)
    throw new AutomationError("Die Angebotsmail geht erst, wenn das Angebot im Shop läuft.");
  const [automation] = await tx
    .select({ pausedAt: automations.pausedAt })
    .from(automations)
    .where(eq(automations.id, view.automationId));
  if (automation?.pausedAt) throw new AutomationError("Der Automat ist angehalten.");
  const server = await getMailServer(tx);
  if (!server?.verifiedAt)
    throw new AutomationError(
      "Erst den eigenen Mailserver einrichten und prüfen (Einstellungen → E-Mail).",
    );
  const [existing] = await tx
    .select({ id: newsletterCampaigns.id })
    .from(newsletterCampaigns)
    .where(eq(newsletterCampaigns.automationCampaignId, campaignId));
  if (existing) throw new AutomationError("Für dieses Angebot gibt es schon eine Mail.");

  const [nl] = await tx
    .insert(newsletterCampaigns)
    .values({
      tenantId,
      subject: content.subject.slice(0, NEWSLETTER_LIMITS.subject),
      preheader: content.preheader.slice(0, NEWSLETTER_LIMITS.preheader),
      body: content.body.slice(0, NEWSLETTER_LIMITS.body),
      ctaLabel: content.ctaLabel.slice(0, NEWSLETTER_LIMITS.ctaLabel),
      ctaHref: content.ctaHref,
      status: "sending",
      createdBy: userId,
      startedBy: userId,
      startedAt: now,
      automationCampaignId: campaignId,
    })
    .returning({ id: newsletterCampaigns.id });
  const inserted = await tx.execute<{ id: string }>(sql`
    insert into ${newsletterDeliveries} (tenant_id, campaign_id, subscriber_id, email)
    select ${tenantId}, ${nl!.id}, s.id, s.email
    from newsletter_subscribers s
    where ${eligible(now)}
    on conflict do nothing
    returning id`);
  if (inserted.length === 0)
    throw new AutomationError(
      "Niemand bekäme die Mail: keine bestätigten Abonnenten oder alle hatten diese Woche schon eine.",
    );
  await tx.insert(jobs).values({
    tenantId,
    type: NEWSLETTER_SEND_JOB,
    status: "queued",
    payload: { campaignId: nl!.id },
    createdBy: userId,
  });
  await automationLogEntry(
    tx,
    tenantId,
    view.automationId,
    `Angebotsmail gestartet: ${inserted.length} Empfänger`,
    { runId: view.runId, userId },
  );
  return inserted.length;
}

/** Angebotsmail stoppen: offene Empfänger übersprungen, Grund im Protokoll */
export async function stopOfferMail(
  tx: Tx,
  tenantId: string,
  newsletterId: string,
  reason: string,
  userId: string | null = null,
): Promise<boolean> {
  const [row] = await tx
    .update(newsletterCampaigns)
    .set({ status: "cancelled", stopReason: reason, finishedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(newsletterCampaigns.id, newsletterId), eq(newsletterCampaigns.status, "sending")))
    .returning({ campaignId: newsletterCampaigns.automationCampaignId });
  if (!row) return false;
  await tx
    .update(newsletterDeliveries)
    .set({ status: "skipped", error: `gestoppt: ${reason}` })
    .where(
      and(
        eq(newsletterDeliveries.campaignId, newsletterId),
        eq(newsletterDeliveries.status, "queued"),
      ),
    );
  if (row.campaignId) {
    const [owner] = await tx
      .select({ automationId: automationRuns.automationId, runId: automationRuns.id })
      .from(campaigns)
      .innerJoin(automationRuns, eq(automationRuns.id, campaigns.runId))
      .where(eq(campaigns.id, row.campaignId));
    if (owner)
      await automationLogEntry(
        tx,
        tenantId,
        owner.automationId,
        `Angebotsmail gestoppt: ${reason}`,
        { runId: owner.runId, userId },
      );
  }
  return true;
}
