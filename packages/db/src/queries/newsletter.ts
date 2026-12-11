import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, ilike, inArray, sql, type SQL } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import {
  jobs,
  newsletterCampaigns,
  newsletterDeliveries,
  newsletterSubscribers,
} from "../schema/index.js";

/*
 * Newsletter-Anmeldung mit Double-Opt-in (W4, docs/NEWSLETTER.md). Die Storefront legt die
 * Anmeldung an und stellt die Bestätigungs-Mail als Job ein; der Worker im Admin verschickt sie
 * und löscht das Token danach aus dem Job. Gespeichert ist nur der Hash des Bestätigungs-Tokens.
 */

export const NEWSLETTER_CONFIRM_DAYS = 7;
/** Unbestätigte Anmeldungen löscht der Worker nach dieser Frist */
export const NEWSLETTER_PENDING_DAYS = 30;
/** Höchstens eine Bestätigungs-Mail je Adresse in diesem Abstand */
export const NEWSLETTER_RESEND_HOURS = 24;
export const NEWSLETTER_MAIL_JOB_TEMPLATE = "newsletter_confirm";

export const NEWSLETTER_STATUS = {
  pending: "Unbestätigt",
  subscribed: "Angemeldet",
  unsubscribed: "Abgemeldet",
} as const;
export type NewsletterStatus = keyof typeof NEWSLETTER_STATUS;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(24).toString("base64url");
export const normalizeNewsletterEmail = (email: string) => email.trim().toLowerCase();

/** Einwilligungstext am Anmeldeformular; danach folgt der Satz mit dem Link zur Datenschutzerklärung */
export function defaultNewsletterConsent(company: string): string {
  return `Ich möchte den Newsletter von ${company} mit Neuheiten und Angeboten per E-Mail erhalten. Die Einwilligung kann ich jederzeit über den Link in jeder Mail widerrufen.`;
}

/** Satz nach dem Einwilligungstext; „Datenschutzerklärung“ ist im Shop ein Link */
export const NEWSLETTER_PRIVACY_NOTE = "Mehr dazu in der Datenschutzerklärung.";

export interface NewsletterSignup {
  email: string;
  /** Text, wie er am Formular stand (Nachweis) */
  consentText: string;
  /** Pfad der Seite */
  source: string;
  ip: string | null;
}

/**
 * Anmelden. Antwortet absichtlich nicht, ob es die Adresse schon gab: „sent“ heißt nur, dass eine
 * Bestätigungs-Mail eingestellt wurde. Angemeldete bekommen keine neue Mail, eine Adresse höchstens
 * eine Mail je NEWSLETTER_RESEND_HOURS. Wer sich abgemeldet hatte, braucht eine neue Bestätigung.
 */
export async function subscribeNewsletter(
  tx: Tx,
  tenantId: string,
  input: NewsletterSignup,
  now = new Date(),
): Promise<"sent" | "skipped"> {
  const email = normalizeNewsletterEmail(input.email);
  const [existing] = await tx
    .select()
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, email))
    .for("update");
  if (existing?.status === "subscribed") return "skipped";
  if (
    existing?.confirmSentAt &&
    now.getTime() - existing.confirmSentAt.getTime() < NEWSLETTER_RESEND_HOURS * 3_600_000
  )
    return "skipped";

  const token = newToken();
  const confirm = {
    status: "pending",
    consentText: input.consentText,
    source: input.source.slice(0, 300),
    signupIp: input.ip,
    confirmIp: null,
    confirmTokenHash: hash(token),
    confirmExpiresAt: new Date(now.getTime() + NEWSLETTER_CONFIRM_DAYS * 86_400_000),
    confirmSentAt: now,
  };
  const [row] = existing
    ? await tx
        .update(newsletterSubscribers)
        .set(confirm)
        .where(eq(newsletterSubscribers.id, existing.id))
        .returning({ id: newsletterSubscribers.id })
    : await tx
        .insert(newsletterSubscribers)
        .values({ tenantId, email, unsubscribeToken: newToken(), createdAt: now, ...confirm })
        .returning({ id: newsletterSubscribers.id });
  await tx.insert(jobs).values({
    tenantId,
    type: "mail",
    status: "queued",
    payload: { template: NEWSLETTER_MAIL_JOB_TEMPLATE, subscriberId: row!.id, token },
  });
  return "sent";
}

/** Bestätigen per Link: nur unbestätigt und nicht abgelaufen. Gibt die Adresse zurück. */
export async function confirmNewsletter(
  tx: Tx,
  token: string,
  ip: string | null,
  now = new Date(),
): Promise<string | null> {
  const [row] = await tx
    .update(newsletterSubscribers)
    .set({
      status: "subscribed",
      confirmedAt: now,
      confirmIp: ip,
      confirmTokenHash: null,
      confirmExpiresAt: null,
      unsubscribedAt: null,
    })
    .where(
      and(
        eq(newsletterSubscribers.confirmTokenHash, hash(token)),
        eq(newsletterSubscribers.status, "pending"),
        gt(newsletterSubscribers.confirmExpiresAt, now),
      ),
    )
    .returning({ email: newsletterSubscribers.email });
  return row?.email ?? null;
}

/** Gilt der Bestätigungslink noch? (Seite vor dem Knopf) */
export async function newsletterConfirmValid(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const [row] = await tx
    .select({ id: newsletterSubscribers.id })
    .from(newsletterSubscribers)
    .where(
      and(
        eq(newsletterSubscribers.confirmTokenHash, hash(token)),
        eq(newsletterSubscribers.status, "pending"),
        gt(newsletterSubscribers.confirmExpiresAt, now),
      ),
    );
  return Boolean(row);
}

/** Adresse zum Abmelde-Link (für die Seite vor dem Knopf) – null, wenn es den Link nicht gibt */
export async function newsletterByUnsubscribeToken(
  tx: Tx,
  token: string,
): Promise<{ email: string; status: NewsletterStatus } | null> {
  const [row] = await tx
    .select({ email: newsletterSubscribers.email, status: newsletterSubscribers.status })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.unsubscribeToken, token));
  return row ? { email: row.email, status: row.status as NewsletterStatus } : null;
}

/** Abmelden per Link. Mehrfaches Abmelden ist kein Fehler. */
export async function unsubscribeNewsletter(
  tx: Tx,
  token: string,
  now = new Date(),
): Promise<boolean> {
  const [row] = await tx
    .select({ id: newsletterSubscribers.id, status: newsletterSubscribers.status })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.unsubscribeToken, token));
  if (!row) return false;
  if (row.status !== "unsubscribed")
    await tx
      .update(newsletterSubscribers)
      .set({
        status: "unsubscribed",
        unsubscribedAt: now,
        confirmTokenHash: null,
        confirmExpiresAt: null,
      })
      .where(eq(newsletterSubscribers.id, row.id));
  return true;
}

/** Daten für die Bestätigungs-Mail (Worker) – null, wenn nicht mehr unbestätigt */
export async function newsletterMailContext(tx: Tx, subscriberId: string) {
  const [row] = await tx
    .select({
      email: newsletterSubscribers.email,
      status: newsletterSubscribers.status,
      unsubscribeToken: newsletterSubscribers.unsubscribeToken,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.id, subscriberId));
  return row?.status === "pending" ? row : null;
}

export type NewsletterSubscriber = typeof newsletterSubscribers.$inferSelect;

export interface NewsletterFilter {
  status?: NewsletterStatus | null;
  q?: string | null;
}

const filterWhere = (f: NewsletterFilter): SQL | undefined =>
  and(
    f.status ? eq(newsletterSubscribers.status, f.status) : undefined,
    f.q?.trim()
      ? ilike(newsletterSubscribers.email, `%${f.q.trim().replace(/[\\%_]/g, "\\$&")}%`)
      : undefined,
  );

/** Liste in der Verwaltung, neueste zuerst */
export async function listNewsletterSubscribers(
  tx: Tx,
  filter: NewsletterFilter = {},
  limit = 200,
): Promise<NewsletterSubscriber[]> {
  return tx
    .select()
    .from(newsletterSubscribers)
    .where(filterWhere(filter))
    .orderBy(desc(newsletterSubscribers.createdAt))
    .limit(limit);
}

export async function newsletterCounts(tx: Tx): Promise<Record<NewsletterStatus, number>> {
  const rows = await tx
    .select({ status: newsletterSubscribers.status, n: count() })
    .from(newsletterSubscribers)
    .groupBy(newsletterSubscribers.status);
  const out: Record<NewsletterStatus, number> = { pending: 0, subscribed: 0, unsubscribed: 0 };
  for (const r of rows) if (r.status in out) out[r.status as NewsletterStatus] = Number(r.n);
  return out;
}

/** Angemeldete für den CSV-Export (nur bestätigte Adressen) */
export async function exportNewsletterSubscribers(tx: Tx) {
  return tx
    .select({
      email: newsletterSubscribers.email,
      createdAt: newsletterSubscribers.createdAt,
      confirmedAt: newsletterSubscribers.confirmedAt,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.status, "subscribed"))
    .orderBy(newsletterSubscribers.confirmedAt);
}

/** Eintrag löschen (Verwaltung) – eine neue Anmeldung ist danach wieder möglich */
export async function deleteNewsletterSubscriber(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .delete(newsletterSubscribers)
    .where(eq(newsletterSubscribers.id, id))
    .returning({ id: newsletterSubscribers.id });
  return rows.length > 0;
}

/** Worker: unbestätigte Anmeldungen nach der Frist löschen (alle Firmen) */
export async function deletePendingNewsletter(
  db: Executor,
  days = NEWSLETTER_PENDING_DAYS,
): Promise<number> {
  const result = await db.execute<{ n: number }>(
    sql`select delete_pending_newsletter(${days}) as n`,
  );
  return Number(result[0]?.n ?? 0);
}

/**
 * Baustein für die Datenschutzerklärung des Händlers (W4). LEGAL_TODO: anwaltlich prüfen lassen,
 * vor allem die Speicherdauer der Nachweise.
 */
export const NEWSLETTER_PRIVACY_TEXT = `Newsletter

Wenn du dich für unseren Newsletter anmeldest, verwenden wir deine E-Mail-Adresse, um dir Neuheiten und Angebote per E-Mail zu schicken. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).

Die Anmeldung erfolgt im Double-Opt-in-Verfahren: Nach der Anmeldung erhältst du eine E-Mail mit einem Link, mit dem du die Anmeldung bestätigst. Erst danach bekommst du den Newsletter. Unbestätigte Anmeldungen löschen wir nach ${NEWSLETTER_PENDING_DAYS} Tagen.

Um nachweisen zu können, dass du eingewilligt hast, speichern wir den Zeitpunkt der Anmeldung und der Bestätigung, die IP-Adresse zu beiden Zeitpunkten, die Seite der Anmeldung und den Wortlaut der Einwilligung (Art. 6 Abs. 1 lit. c und f DSGVO).

Du kannst die Einwilligung jederzeit widerrufen, z. B. über den Abmelde-Link in jeder E-Mail. Nach dem Widerruf schicken wir dir keinen Newsletter mehr. Die Angaben zur Einwilligung bewahren wir als Nachweis auf, solange Ansprüche daraus geltend gemacht werden können (in der Regel drei Jahre ab Ende des Jahres der Abmeldung).

Die Anmeldung und der Versand laufen über wawisys, unseren Dienstleister für Shop und Warenwirtschaft, als Auftragsverarbeiter (Art. 28 DSGVO).`;

/* ---------- Schritt 2: Aussendungen ---------- */

export const NEWSLETTER_SEND_JOB = "newsletter_send";
export const NEWSLETTER_LIMITS = {
  subject: 150,
  preheader: 150,
  body: 20_000,
  ctaLabel: 40,
} as const;
/** Versuche je Empfänger, bevor er als fehlgeschlagen gilt */
export const NEWSLETTER_MAX_ATTEMPTS = 3;

export const CAMPAIGN_STATUS = {
  draft: "Entwurf",
  sending: "Wird versendet",
  sent: "Versendet",
  cancelled: "Gestoppt",
} as const;
export type CampaignStatus = keyof typeof CAMPAIGN_STATUS;

export class NewsletterError extends Error {}

export type NewsletterCampaign = typeof newsletterCampaigns.$inferSelect;

export interface CampaignInput {
  subject: string;
  preheader: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface DeliveryStats {
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
}

const EMPTY_STATS: DeliveryStats = { queued: 0, sent: 0, failed: 0, skipped: 0 };

async function deliveryStats(tx: Tx, campaignIds: string[]): Promise<Map<string, DeliveryStats>> {
  const out = new Map<string, DeliveryStats>();
  if (campaignIds.length === 0) return out;
  const rows = await tx
    .select({
      campaignId: newsletterDeliveries.campaignId,
      status: newsletterDeliveries.status,
      n: count(),
    })
    .from(newsletterDeliveries)
    .where(inArray(newsletterDeliveries.campaignId, campaignIds))
    .groupBy(newsletterDeliveries.campaignId, newsletterDeliveries.status);
  for (const r of rows) {
    const stats = out.get(r.campaignId) ?? { ...EMPTY_STATS };
    if (r.status in stats) stats[r.status as keyof DeliveryStats] = Number(r.n);
    out.set(r.campaignId, stats);
  }
  return out;
}

export async function listNewsletterCampaigns(tx: Tx) {
  const rows = await tx
    .select()
    .from(newsletterCampaigns)
    .orderBy(desc(newsletterCampaigns.createdAt))
    .limit(100);
  const stats = await deliveryStats(
    tx,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, stats: stats.get(r.id) ?? { ...EMPTY_STATS } }));
}

export async function getNewsletterCampaign(tx: Tx, id: string) {
  const [row] = await tx.select().from(newsletterCampaigns).where(eq(newsletterCampaigns.id, id));
  if (!row) return null;
  const stats = (await deliveryStats(tx, [id])).get(id) ?? { ...EMPTY_STATS };
  return { ...row, stats };
}

export async function createNewsletterCampaign(
  tx: Tx,
  tenantId: string,
  userId: string | null,
): Promise<string> {
  const [row] = await tx
    .insert(newsletterCampaigns)
    .values({ tenantId, createdBy: userId })
    .returning({ id: newsletterCampaigns.id });
  return row!.id;
}

async function draftOnly(tx: Tx, id: string): Promise<NewsletterCampaign> {
  const [row] = await tx
    .select()
    .from(newsletterCampaigns)
    .where(eq(newsletterCampaigns.id, id))
    .for("update");
  if (!row) throw new NewsletterError("Newsletter nicht gefunden.");
  if (row.status !== "draft")
    throw new NewsletterError(
      "Dieser Newsletter ist schon verschickt und lässt sich nicht mehr ändern.",
    );
  return row;
}

export async function saveNewsletterCampaign(
  tx: Tx,
  id: string,
  input: CampaignInput,
  now = new Date(),
): Promise<void> {
  await draftOnly(tx, id);
  await tx
    .update(newsletterCampaigns)
    .set({
      subject: input.subject.slice(0, NEWSLETTER_LIMITS.subject),
      preheader: input.preheader.slice(0, NEWSLETTER_LIMITS.preheader),
      body: input.body.slice(0, NEWSLETTER_LIMITS.body),
      ctaLabel: input.ctaLabel.slice(0, NEWSLETTER_LIMITS.ctaLabel),
      ctaHref: input.ctaHref,
      updatedAt: now,
    })
    .where(eq(newsletterCampaigns.id, id));
}

export async function deleteNewsletterCampaign(tx: Tx, id: string): Promise<void> {
  await draftOnly(tx, id);
  await tx.delete(newsletterCampaigns).where(eq(newsletterCampaigns.id, id));
}

/**
 * Versand starten: Empfänger = alle in diesem Moment Angemeldeten. Danach ist der Newsletter fest.
 * Gibt die Zahl der Empfänger zurück.
 */
export async function startNewsletterCampaign(
  tx: Tx,
  tenantId: string,
  id: string,
  userId: string | null,
  now = new Date(),
): Promise<number> {
  const row = await draftOnly(tx, id);
  if (!row.subject.trim()) throw new NewsletterError("Bitte gib einen Betreff ein.");
  if (!row.body.trim()) throw new NewsletterError("Bitte schreib einen Text.");
  const inserted = await tx.execute<{ id: string }>(sql`
    insert into ${newsletterDeliveries} (tenant_id, campaign_id, subscriber_id, email)
    select ${tenantId}, ${id}, s.id, s.email
    from ${newsletterSubscribers} s
    where s.status = 'subscribed'
    on conflict do nothing
    returning id`);
  if (inserted.length === 0)
    throw new NewsletterError("Es gibt noch keine angemeldeten Abonnenten.");
  await tx
    .update(newsletterCampaigns)
    .set({ status: "sending", startedAt: now, startedBy: userId, updatedAt: now })
    .where(eq(newsletterCampaigns.id, id));
  await tx.insert(jobs).values({
    tenantId,
    type: NEWSLETTER_SEND_JOB,
    status: "queued",
    payload: { campaignId: id },
    createdBy: userId,
  });
  return inserted.length;
}

/** Versand stoppen: offene Empfänger werden übersprungen */
export async function cancelNewsletterCampaign(tx: Tx, id: string, now = new Date()) {
  const [row] = await tx
    .update(newsletterCampaigns)
    .set({ status: "cancelled", finishedAt: now, updatedAt: now })
    .where(and(eq(newsletterCampaigns.id, id), eq(newsletterCampaigns.status, "sending")))
    .returning({ id: newsletterCampaigns.id });
  if (!row) throw new NewsletterError("Dieser Newsletter wird gerade nicht versendet.");
  await tx
    .update(newsletterDeliveries)
    .set({ status: "skipped", error: "gestoppt" })
    .where(and(eq(newsletterDeliveries.campaignId, id), eq(newsletterDeliveries.status, "queued")));
}

export interface DeliveryToSend {
  id: string;
  email: string;
  attempts: number;
  /** null = inzwischen abgemeldet oder gelöscht → überspringen */
  unsubscribeToken: string | null;
}

/** Worker: nächste offene Empfänger einer laufenden Aussendung (gesperrt bis Transaktionsende) */
export async function nextNewsletterDeliveries(
  tx: Tx,
  campaignId: string,
  limit: number,
): Promise<{ campaign: NewsletterCampaign | null; deliveries: DeliveryToSend[] }> {
  const [campaign] = await tx
    .select()
    .from(newsletterCampaigns)
    .where(eq(newsletterCampaigns.id, campaignId));
  if (!campaign || campaign.status !== "sending")
    return { campaign: campaign ?? null, deliveries: [] };
  const rows = await tx.execute<{
    id: string;
    email: string;
    attempts: number;
    unsubscribe_token: string | null;
  }>(sql`
    select d.id, d.email, d.attempts,
      case when s.status = 'subscribed' then s.unsubscribe_token end as unsubscribe_token
    from ${newsletterDeliveries} d
    left join ${newsletterSubscribers} s on s.id = d.subscriber_id
    where d.campaign_id = ${campaignId} and d.status = 'queued'
    order by d.attempts, d.id
    limit ${limit}
    for update of d skip locked`);
  return {
    campaign,
    deliveries: rows.map((r) => ({
      id: r.id,
      email: r.email,
      attempts: Number(r.attempts),
      unsubscribeToken: r.unsubscribe_token,
    })),
  };
}

/** Worker: Ergebnis je Empfänger festhalten */
export async function markNewsletterDelivery(
  tx: Tx,
  delivery: DeliveryToSend,
  result: { ok: true } | { ok: false; error: string } | { skipped: string },
  now = new Date(),
): Promise<void> {
  if ("skipped" in result) {
    await tx
      .update(newsletterDeliveries)
      .set({ status: "skipped", error: result.skipped })
      .where(eq(newsletterDeliveries.id, delivery.id));
    return;
  }
  if (result.ok) {
    await tx
      .update(newsletterDeliveries)
      .set({ status: "sent", sentAt: now, attempts: delivery.attempts + 1, error: null })
      .where(eq(newsletterDeliveries.id, delivery.id));
    return;
  }
  const attempts = delivery.attempts + 1;
  await tx
    .update(newsletterDeliveries)
    .set({
      status: attempts >= NEWSLETTER_MAX_ATTEMPTS ? "failed" : "queued",
      attempts,
      error: result.error.slice(0, 300),
    })
    .where(eq(newsletterDeliveries.id, delivery.id));
}

/** Worker: noch offene Empfänger? Sonst die Aussendung abschließen. Gibt die Zahl der offenen zurück. */
export async function finishNewsletterCampaignIfDone(
  tx: Tx,
  campaignId: string,
  now = new Date(),
): Promise<number> {
  const [open] = await tx
    .select({ n: count() })
    .from(newsletterDeliveries)
    .where(
      and(
        eq(newsletterDeliveries.campaignId, campaignId),
        eq(newsletterDeliveries.status, "queued"),
      ),
    );
  const remaining = Number(open?.n ?? 0);
  if (remaining === 0)
    await tx
      .update(newsletterCampaigns)
      .set({ status: "sent", finishedAt: now, updatedAt: now })
      .where(
        and(eq(newsletterCampaigns.id, campaignId), eq(newsletterCampaigns.status, "sending")),
      );
  return remaining;
}

/** Worker: nächste Portion einplanen */
export async function scheduleNewsletterSend(
  tx: Tx,
  tenantId: string,
  campaignId: string,
  runAfter: Date,
): Promise<void> {
  await tx.insert(jobs).values({
    tenantId,
    type: NEWSLETTER_SEND_JOB,
    status: "queued",
    payload: { campaignId },
    runAfter,
  });
}
