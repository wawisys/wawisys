import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";
import { orders, shipments } from "./orders.js";
import { tenantId } from "./tenant.js";

/** DHL direkt (P1b): Absender wie er aufs Etikett kommt */
export interface ShippingSender {
  name: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  /** ISO-3166 alpha-2, z. B. DE */
  country: string;
  email: string;
  phone: string;
}

/**
 * Zugang zu einem Versanddienst für Etiketten (Sprint P1: Sendcloud, P1b: DHL direkt). Der geheime
 * Schlüssel bzw. das Passwort liegt verschlüsselt (secret-box, PAYMENT_SECRET); RLS in Migration
 * 0088. Bei DHL: `publicKey` = Systembenutzer des Geschäftskundenportals.
 */
export const shippingAccounts = pgTable(
  "shipping_accounts",
  {
    tenantId: tenantId(),
    provider: text().$type<"sendcloud" | "dhl">().notNull(),
    publicKey: text().notNull(),
    secretEncrypted: text().notNull(),
    /** Letzte Zeichen des geheimen Schlüssels zur Anzeige */
    keyHint: text().notNull(),
    /** Absenderadresse beim Anbieter (Sendcloud: Nummer) und wie sie angezeigt wird */
    senderAddressId: text(),
    senderLabel: text(),
    labelFormat: text().$type<"a4" | "a6">().notNull().default("a4"),
    /** Verpackung in Gramm, kommt auf jedes Paket */
    packagingWeight: integer().notNull().default(0),
    /** Für Varianten ohne Gewicht, in Gramm */
    defaultWeight: integer().notNull().default(500),
    /** DHL: Abrechnungsnummer (14 Zeichen) je Produkt, z. B. { V01PAK: "…" } */
    billingNumbers: jsonb().$type<Record<string, string>>().notNull().default({}),
    /** DHL: Absender (Sendcloud nutzt seine eigenen Absenderadressen) */
    sender: jsonb().$type<ShippingSender>(),
    /** DHL: Testmodus – alles läuft gegen die DHL-Sandbox, nichts wird berechnet */
    sandbox: boolean().notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.provider] }),
    check("shipping_accounts_provider", sql`${t.provider} in ('sendcloud', 'dhl')`),
    check("shipping_accounts_format", sql`${t.labelFormat} in ('a4', 'a6')`),
    check(
      "shipping_accounts_weights",
      sql`${t.packagingWeight} between 0 and 100000 and ${t.defaultWeight} between 1 and 1000000`,
    ),
  ],
);

/**
 * Versandetikett einer Bestellung (P1 Schritt 2). Das PDF liegt im Speicher unter `file`
 * (nicht öffentlich, Auslieferung nur im Admin). Storniert bleibt die Zeile als Nachweis.
 */
export const shippingLabels = pgTable(
  "shipping_labels",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    provider: text().$type<"sendcloud" | "dhl">().notNull(),
    /** Sendung beim Anbieter (zum Stornieren) und das Paket darin (für das PDF) */
    shipmentId: text().notNull(),
    parcelId: text().notNull(),
    optionCode: text().notNull(),
    optionName: text().notNull(),
    carrierCode: text().notNull().default(""),
    carrierName: text().notNull().default(""),
    trackingNumber: text(),
    /** Gramm, wie gemeldet */
    weight: integer().notNull(),
    file: text(),
    status: text().$type<"created" | "cancelled">().notNull().default("created"),
    /** Kostenloses Test-Etikett (Testbestellung) */
    test: boolean().notNull().default(false),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    cancelledAt: timestamp({ withTimezone: true }),
    /** Letzter Stand von Sendcloud (Webhook) oder DHL (Sendungsverfolgung), z. B. „Zugestellt“ */
    statusId: integer(),
    statusMessage: text(),
    statusAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    /** Letzte Abfrage der DHL-Sendungsverfolgung (P1b Schritt 3) */
    trackingCheckedAt: timestamp({ withTimezone: true }),
    /**
     * Teilsendung, zu der das Etikett gehört (L3). Ohne Sendung ist es das offene Etikett der
     * Bestellung; davon gibt es höchstens eins.
     */
    orderShipmentId: uuid(),
  },
  (t) => [
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "shipping_labels_order_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.orderShipmentId, t.tenantId],
      foreignColumns: [shipments.id, shipments.tenantId],
      name: "shipping_labels_shipment_same_tenant",
    }).onDelete("cascade"),
    index().on(t.orderId),
    index().on(t.tenantId, t.parcelId),
    check("shipping_labels_status", sql`${t.status} in ('created', 'cancelled')`),
  ],
);
