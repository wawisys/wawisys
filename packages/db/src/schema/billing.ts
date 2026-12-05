import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  integer,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { Billing, PlanId } from "../plans.js";
import { user } from "./auth.js";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/*
 * Abos der Händler bei wawisys, abgerechnet über PayPal (Phase T, ENTSCHEIDUNGEN.md, Punkt 33).
 * PayPal ist die Wahrheit, diese Tabelle ihre Abschrift: Den Status schreibt nur der Abgleich mit
 * PayPal (Rückkehr, Webhook, Kündigung), nie der Inhalt einer Anfrage. Vorlage: wanalyse (S16).
 */

/** pending: bei PayPal angelegt, noch nicht bestätigt · active · suspended (Zahlung offen) ·
 * cancelled (gekündigt, gilt bis paid_until) · expired */
export type SubscriptionStatus = "pending" | "active" | "suspended" | "cancelled" | "expired";

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    plan: text().$type<PlanId>().notNull(),
    billing: text().$type<Billing>().notNull(),
    /** Nettobetrag beim Abschluss – ein späterer Preis ändert laufende Abos nicht */
    netCents: integer().notNull(),
    status: text().$type<SubscriptionStatus>().notNull().default("pending"),
    paypalId: text(),
    /** Bezahlt bis (nächste Abbuchung laut PayPal); nach einer Kündigung der letzte bekannte Tag */
    paidUntil: timestamp({ withTimezone: true }),
    /** Seit wann eine Zahlung offen ist (suspended) – nach 30 Tagen wird der Shop geschlossen (T2) */
    paymentFailedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    /** Letzte Zahlung bei PayPal zurückgebucht oder erstattet – das Abo gilt sofort nicht mehr,
     * bis wieder eine Zahlung durchgeht (Len, 26.10.) */
    reversedAt: timestamp({ withTimezone: true }),
    /** Tarifwechsel (T2): das Abo, das dieses ablöst – Upgrade sofort, Downgrade ab startsAt */
    replacesId: uuid().references((): AnyPgColumn => subscriptions.id, { onDelete: "set null" }),
    /** Gilt erst ab hier (Downgrade zum Ende des bezahlten Zeitraums des alten Abos) */
    startsAt: timestamp({ withTimezone: true }),
    /** Wechsel ausgeführt: altes Abo bei PayPal gekündigt, beim Upgrade der Rest erstattet */
    switchedAt: timestamp({ withTimezone: true }),
    /** Vorzeitig beendet (Upgrade) – gilt ab hier nicht mehr, auch wenn paid_until später liegt */
    endedAt: timestamp({ withTimezone: true }),
    /** Beim Upgrade erstatteter Rest der letzten Zahlung (brutto, Cent) */
    refundCents: integer(),
    /** Wie viele Hinweise zur offenen Zahlung verschickt sind (Tag 1, 14, 25) */
    noticesSent: integer().notNull().default(0),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    syncedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex().on(t.paypalId),
    index().on(t.tenantId, t.createdAt),
    check("subscriptions_plan", sql`${t.plan} in ('start', 'shop', 'team')`),
    check("subscriptions_billing", sql`${t.billing} in ('monthly', 'yearly')`),
    check(
      "subscriptions_status",
      sql`${t.status} in ('pending', 'active', 'suspended', 'cancelled', 'expired')`,
    ),
  ],
);
