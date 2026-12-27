import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  integer,
  check,
  jsonb,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { InvoiceData } from "../invoice-rules.js";
import type { AiRuns, Billing, PlanId } from "../plans.js";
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
    /** Zusatzpaket „+ KI“: Läufe des KI Automaten im Monat (0, 4, 8, 12) – im Betrag enthalten */
    aiRuns: integer().$type<AiRuns>().notNull().default(0),
    /** Nettobetrag beim Abschluss (Tarif plus „+ KI“) – ein späterer Preis ändert laufende Abos nicht */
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
    check("subscriptions_ai_runs", sql`${t.aiRuns} in (0, 4, 8, 12)`),
    check("subscriptions_billing", sql`${t.billing} in ('monthly', 'yearly')`),
    check(
      "subscriptions_status",
      sql`${t.status} in ('pending', 'active', 'suspended', 'cancelled', 'expired')`,
    ),
  ],
);

/*
 * Rechnungen von wawisys an die Händler (Sprint T3): je Zahlung bei PayPal eine Rechnung, je
 * Erstattung eine Gutschrift. Nummern WS-<Jahr>-<lfd. Nr.> über alle Firmen hinweg – vergeben von
 * next_billing_invoice_number() (SECURITY DEFINER, Zähler ohne Zugriff der App). Die Daten sind
 * beim Anlegen eingefroren; geändert wird danach nur `mailed_at`.
 */
export type BillingInvoiceKind = "invoice" | "credit";

export const billingInvoices = pgTable(
  "billing_invoices",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    subscriptionId: uuid()
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    kind: text().$type<BillingInvoiceKind>().notNull(),
    year: integer().notNull(),
    number: integer().notNull(),
    displayNumber: text().notNull(),
    /** Anlass, genau einmal: `payment:<PayPal-Zahlung>` bzw. `refund:<Schlüssel>` */
    sourceKey: text().notNull(),
    /** Zahlung bei PayPal (bei Gutschriften die korrigierte) */
    paypalTransactionId: text().notNull(),
    /** Gutschrift: die korrigierte Rechnung */
    creditForId: uuid().references((): AnyPgColumn => billingInvoices.id, {
      onDelete: "cascade",
    }),
    issuedAt: timestamp({ withTimezone: true }).notNull(),
    netCents: integer().notNull(),
    taxCents: integer().notNull(),
    grossCents: integer().notNull(),
    data: jsonb().$type<InvoiceData>().notNull(),
    /** Unter STORAGE_DIR, nie öffentlich ausgeliefert */
    filePath: text().notNull(),
    mailedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.displayNumber),
    uniqueIndex().on(t.year, t.number),
    uniqueIndex().on(t.sourceKey),
    index().on(t.tenantId, t.issuedAt),
    index().on(t.paypalTransactionId),
    check("billing_invoices_kind", sql`${t.kind} in ('invoice', 'credit')`),
    check("billing_invoices_amounts", sql`${t.grossCents} = ${t.netCents} + ${t.taxCents}`),
  ],
);

/** Zähler je Jahr für next_billing_invoice_number() – ohne Mandant, die App hat keinen Zugriff */
export const billingInvoiceNumbers = pgTable("billing_invoice_numbers", {
  year: integer().primaryKey(),
  last: integer().notNull().default(0),
});
