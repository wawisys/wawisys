import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";
import { orders } from "./orders.js";
import { tenantId, tenants } from "./tenant.js";

/**
 * Zahlungserinnerungen für offene Vorkasse-Bestellungen (Phase O, Sprint O1). Ohne Zeile: aus.
 * Tage zählen ab der Bestellung; der Worker hält zwischen zwei Stufen aber mindestens den
 * Abstand der Einstellung ein – auch wenn die Erinnerungen erst später eingeschaltet werden.
 */
export const paymentReminderSettings = pgTable("payment_reminder_settings", {
  tenantId: uuid()
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(false),
  /** Erste Erinnerung so viele Tage nach der Bestellung */
  firstDays: integer().notNull().default(7),
  /** Letzte Erinnerung; null = nur eine */
  secondDays: integer().default(14),
  /** Automatisch stornieren; null = nie */
  cancelDays: integer().default(21),
  updatedAt: updatedAt(),
});

/**
 * Kauf auf Rechnung und Mahnwesen (Phase O, Sprint O2). Ohne Zeile: aus. Stufe 1 ist eine
 * gebührenfreie Zahlungserinnerung so viele Tage nach Fälligkeit, jede weitere Stufe folgt nach
 * der Zahlungsfrist der vorigen und kostet die Mahngebühr.
 */
export const invoiceSettings = pgTable(
  "invoice_settings",
  {
    tenantId: uuid()
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Zahlart „Rechnung“ für freigegebene Kunden anbieten */
    enabled: boolean().notNull().default(false),
    /** Standard-Zahlungsziel in Tagen ab Versand */
    termDays: integer().notNull().default(14),
    /** Mahnungen automatisch verschicken (sonst nur von Hand) */
    autoDunning: boolean().notNull().default(false),
    /** Anzahl Stufen (1–3) */
    levels: integer().notNull().default(3),
    /** Zahlungserinnerung so viele Tage nach Fälligkeit */
    firstDays: integer().notNull().default(7),
    /** Zahlungsfrist je Mahnung = Abstand bis zur nächsten Stufe */
    intervalDays: integer().notNull().default(10),
    /** Mahngebühr in Cent ab Stufe 2 */
    fee: integer().notNull().default(250),
    /** Verzugszinsen ab dem Tag nach der Zahlungserinnerung (O3) */
    interestEnabled: boolean().notNull().default(false),
    /** Basiszinssatz in Hundertstel Prozent (127 = 1,27 %); null = keine Zinsen */
    baseRate: integer(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "invoice_settings_ranges",
      sql`${t.termDays} between 0 and 120 and ${t.levels} between 1 and 3 and ${t.firstDays} between 1 and 60 and ${t.intervalDays} between 3 and 30 and ${t.fee} between 0 and 4000`,
    ),
    check(
      "invoice_settings_base_rate",
      sql`${t.baseRate} is null or ${t.baseRate} between -1000 and 1000`,
    ),
  ],
);

/**
 * Verschickte Mahnungen (O2) – Grundlage für das Mahn-PDF, das jederzeit gleich wieder entsteht.
 * Beträge in Cent: `fee` diese Stufe, `fees` alle Gebühren bis hier, `amount` offen insgesamt.
 */
export const dunningNotices = pgTable(
  "dunning_notices",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    level: integer().notNull(),
    /** Name der Stufe beim Versand, z. B. „1. Mahnung“ */
    label: text().notNull(),
    fee: integer().notNull(),
    fees: integer().notNull(),
    amount: integer().notNull(),
    /** Teilzahlungen bis zur Mahnung (O3) */
    paid: integer().notNull().default(0),
    /** Verzugszinsen bis zur Mahnung, insgesamt (O3) */
    interest: integer().notNull().default(0),
    /** Neue Zahlungsfrist (Berliner Tag) */
    deadline: date({ mode: "string" }).notNull(),
    /** Von Hand oder automatisch */
    manual: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
    }).onDelete("cascade"),
    index().on(t.tenantId, t.orderId),
    uniqueIndex().on(t.orderId, t.level, t.createdAt),
  ],
);

/**
 * Zahlungseingänge auf Rechnungen (O3): auch Teilbeträge, mehrere je Bestellung. Die Summe steht
 * zusätzlich in `orders.paid_amount`; erreicht sie den offenen Betrag, ist die Rechnung bezahlt.
 */
export const invoicePayments = pgTable(
  "invoice_payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    amount: integer().notNull(),
    /** Tag des Zahlungseingangs (Kontoauszug) */
    paidAt: timestamp({ withTimezone: true }).notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "invoice_payments_order_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.orderId),
    check("invoice_payments_amount", sql`${t.amount} > 0`),
  ],
);
