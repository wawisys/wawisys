import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
