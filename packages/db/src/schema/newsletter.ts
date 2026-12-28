import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { campaigns } from "./automations.js";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Newsletter-Abonnenten (W4, docs/NEWSLETTER.md): Anmeldung mit Double-Opt-in. Gespeichert wird,
 * was als Nachweis der Einwilligung nötig ist (Text, Zeitpunkte, IP bei Anmeldung und
 * Bestätigung). Bestätigungs-Token nur als SHA-256, das Abmelde-Token im Klartext (nur Abmelden, in jeder Mail gleich). Abgemeldete bleiben als Nachweis stehen.
 * RLS in Migration 0094.
 */
export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** klein geschrieben */
    email: text().notNull(),
    /** pending = unbestätigt, subscribed = angemeldet, unsubscribed = abgemeldet */
    status: text().notNull().default("pending"),
    /** Einwilligungstext, wie er beim Anmelden angezeigt wurde */
    consentText: text().notNull(),
    /** Pfad der Seite, auf der angemeldet wurde */
    source: text().notNull().default(""),
    signupIp: text(),
    confirmIp: text(),
    confirmTokenHash: text(),
    confirmExpiresAt: timestamp({ withTimezone: true }),
    /** Letzte Bestätigungs-Mail – höchstens eine je 24 Stunden */
    confirmSentAt: timestamp({ withTimezone: true }),
    /** Klartext: bleibt in jeder Mail gleich und erlaubt nur das Abmelden */
    unsubscribeToken: text().notNull(),
    createdAt: createdAt(),
    confirmedAt: timestamp({ withTimezone: true }),
    unsubscribedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique("newsletter_subscribers_tenant_email").on(t.tenantId, t.email),
    index().on(t.tenantId, t.status),
    index().on(t.confirmTokenHash),
    unique("newsletter_subscribers_unsubscribe_token").on(t.unsubscribeToken),
    check(
      "newsletter_subscribers_status",
      sql`${t.status} in ('pending', 'subscribed', 'unsubscribed')`,
    ),
  ],
);

/**
 * Newsletter-Aussendungen (W4, Schritt 2). draft = in Arbeit, sending = läuft, sent = fertig,
 * cancelled = gestoppt. Nach dem Start nicht mehr änderbar. RLS in Migration 0095.
 */
export const newsletterCampaigns = pgTable(
  "newsletter_campaigns",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    subject: text().notNull().default(""),
    /** Vorschautext im Postfach (Preheader) */
    preheader: text().notNull().default(""),
    /** Text im Format der Inhaltsseiten (content-rules.ts) */
    body: text().notNull().default(""),
    ctaLabel: text().notNull().default(""),
    ctaHref: text().notNull().default(""),
    status: text().notNull().default("draft"),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp({ withTimezone: true }),
    startedBy: text(),
    finishedAt: timestamp({ withTimezone: true }),
    /**
     * Angebotsmail des KI Automat (Sprint 5): Kampagne des Laufs; Text und Preis entstehen beim
     * Versand aus dem Angebot von heute. null = normaler Newsletter.
     */
    automationCampaignId: uuid().references(() => campaigns.id, { onDelete: "set null" }),
    /** Warum gestoppt (Ausverkauf, „Alles anhalten“, zu viele Fehler) */
    stopReason: text(),
  },
  (t) => [
    index().on(t.tenantId, t.createdAt),
    unique("newsletter_campaigns_automation").on(t.automationCampaignId),
    check(
      "newsletter_campaigns_status",
      sql`${t.status} in ('draft', 'sending', 'sent', 'cancelled')`,
    ),
  ],
);

/**
 * Empfänger einer Aussendung, beim Start festgehalten. queued = offen, sent = verschickt,
 * failed = nach drei Versuchen aufgegeben, skipped = inzwischen abgemeldet oder gestoppt.
 */
export const newsletterDeliveries = pgTable(
  "newsletter_deliveries",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    campaignId: uuid()
      .notNull()
      .references(() => newsletterCampaigns.id, { onDelete: "cascade" }),
    subscriberId: uuid().references(() => newsletterSubscribers.id, { onDelete: "set null" }),
    email: text().notNull(),
    status: text().notNull().default("queued"),
    attempts: integer().notNull().default(0),
    error: text(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique("newsletter_deliveries_campaign_email").on(t.campaignId, t.email),
    index().on(t.campaignId, t.status),
    check(
      "newsletter_deliveries_status",
      sql`${t.status} in ('queued', 'sent', 'failed', 'skipped')`,
    ),
  ],
);
