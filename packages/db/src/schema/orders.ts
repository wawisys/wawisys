import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { BoxItem } from "../box-rules.js";
import type { GiftInfo, PlanTerms } from "../subscription-rules.js";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";
import { customers, type Address } from "./customers.js";
import { shops, tenantId } from "./tenant.js";

/**
 * Bestellungen (Sprint C3). Positionen sind Momentaufnahmen (Titel, Preis, Steuer zum
 * Kaufzeitpunkt) – spätere Änderungen am Artikel ändern alte Bestellungen nicht.
 *
 * new = eingegangen (bei Vorkasse: Zahlung offen), paid, shipped, cancelled
 */
export const orderStatusEnum = pgEnum("order_status", ["new", "paid", "shipped", "cancelled"]);

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    /** Fortlaufend je Tenant ab 1001 */
    number: integer().notNull(),
    status: orderStatusEnum().notNull().default("new"),
    /** Testbestellung aus einem Shop im Vorschau-Modus (ENTSCHEIDUNGEN.md, Punkt 16) */
    test: boolean().notNull().default(false),
    customerId: uuid().references(() => customers.id, { onDelete: "set null" }),
    email: text().notNull(),
    phone: text(),
    billingAddress: jsonb().$type<Address>().notNull(),
    shippingAddress: jsonb().$type<Address>().notNull(),
    shippingZone: text(),
    /**
     * Geht ein Paket raus? false, wenn keine Position versendet wird (S8, Lieferart „ohne
     * Versand“) – dann gilt die Bestellung mit der Zahlung als erledigt („shipped“).
     */
    ships: boolean().notNull().default(true),
    /** Beträge in Cent, brutto */
    subtotal: integer().notNull(),
    shippingCost: integer().notNull(),
    /**
     * Rabattcode (P2): Nachlass auf die Waren (Cent, auf die Positionen verteilt) und der Code.
     * Beim Gratisversand ist `shippingCost` 0 und `discount` 0 – der Code steht trotzdem hier.
     */
    discount: integer().notNull().default(0),
    discountCode: text(),
    total: integer().notNull(),
    /** Enthaltene Umsatzsteuer je Satz, z. B. { "19": 797 } (Cent) */
    taxes: jsonb().$type<Record<string, number>>().notNull().default({}),
    smallBusiness: boolean().notNull().default(false),
    paymentProvider: text().notNull(),
    /** Zahlungs-ID beim Anbieter, z. B. tr_… bei Mollie */
    paymentRef: text(),
    /** Letzter Status beim Anbieter (open, paid, canceled, expired, failed …), null bei Vorkasse */
    paymentStatus: text(),
    note: text().notNull().default(""),
    /** Geschenk (S7): Gruß fürs Paket, Mail des Beschenkten; keine Preise beilegen */
    /**
     * Digitale Inhalte (S8): Zeitpunkt der ausdrücklichen Zustimmung zum sofortigen Download mit
     * Kenntnis vom Verlust des Widerrufsrechts (§ 356 Abs. 5 BGB); null = keine digitalen Inhalte
     */
    digitalConsentAt: timestamp({ withTimezone: true }),
    giftInfo: jsonb().$type<GiftInfo>(),
    /** Häkchen in der Kasse: nach der Lieferung um eine Bewertung bitten (R2, BGH VI ZR 225/17) */
    reviewConsentAt: timestamp({ withTimezone: true }),
    /** Geheimnis für die Statusseite ohne Login */
    statusToken: text().notNull(),
    paidAt: timestamp({ withTimezone: true }),
    shippedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    /** Versanddienst (dhl, dpd, hermes, gls, ups, post, other) und Sendungsnummer */
    carrier: text(),
    trackingNumber: text(),
    /** Retouren-Sendungsnummer (beiliegendes Rücksendeetikett) – OTTO verlangt sie beim Versand */
    returnCarrier: text(),
    returnTrackingNumber: text(),
    /** Erstattung beim Zahlungsanbieter (Storno), z. B. re_… bei Mollie */
    refundRef: text(),
    refundedAt: timestamp({ withTimezone: true }),
    /** Zahlungserinnerungen bei Vorkasse (Phase O): Anzahl und Zeitpunkt der letzten */
    paymentReminders: integer().notNull().default(0),
    paymentRemindedAt: timestamp({ withTimezone: true }),
    /**
     * Kauf auf Rechnung (Phase O2): Zahlungsziel in Tagen ab Versand (beim Bestellen vom Kunden
     * übernommen), Fälligkeit (beim Versand gesetzt), erreichte Mahnstufe, Zeitpunkt der letzten
     * Mahnung und die Mahngebühren bisher (Cent, nicht umsatzsteuerbar – nicht in `total`)
     */
    paymentTermDays: integer(),
    paymentDueAt: timestamp({ withTimezone: true }),
    dunningLevel: integer().notNull().default(0),
    dunningAt: timestamp({ withTimezone: true }),
    dunningFees: integer().notNull().default(0),
    /** Teilzahlungen auf die Rechnung (O3), Summe aus `invoice_payments` */
    paidAmount: integer().notNull().default(0),
    /**
     * Rücksendungen (C8): Summe aller Erstattungen und Gutschriften (Cent, brutto). Bei Kauf auf
     * Rechnung mindert sie den offenen Betrag; mehr als `total` geht nicht.
     */
    credited: integer().notNull().default(0),
    /**
     * Verlängerung eines Kundenabos (Sprint S3): Vertrag und Nummer der Lieferung. Fremdschlüssel
     * (subscription_contract_id, tenant_id) in Migration 0057 – ON DELETE SET NULL
     */
    subscriptionContractId: uuid(),
    subscriptionCycle: integer(),
    /**
     * Verkaufskanal (Phase N): „shop“ oder ein Marktplatz. Bei Marktplätzen die Bestellnummer
     * dort, der Mitgliedsname des Käufers (gelöscht, wenn er sein Konto dort schließt) und wann
     * die Sendungsnummer an den Marktplatz ging.
     */
    channel: text().notNull().default("shop"),
    channelOrderId: text(),
    channelBuyer: text(),
    channelReportedAt: timestamp({ withTimezone: true }),
    /** Erste Teilsendung (Versand ausbauen): Status bleibt „bezahlt“, bis der Rest raus ist */
    partiallyShippedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.number),
    uniqueIndex().on(t.statusToken),
    unique("orders_id_tenant").on(t.id, t.tenantId),
    index().on(t.tenantId, t.createdAt),
    index().on(t.paymentRef),
    index().on(t.subscriptionContractId),
    uniqueIndex("orders_channel_order")
      .on(t.tenantId, t.channel, t.channelOrderId)
      .where(sql`${t.channelOrderId} is not null`),
    check("orders_channel", sql`${t.channel} in ('shop', 'ebay', 'amazon', 'otto')`),
    check(
      "orders_amounts",
      sql`${t.subtotal} >= 0 and ${t.shippingCost} >= 0 and ${t.discount} between 0 and ${t.subtotal} and ${t.total} = ${t.subtotal} + ${t.shippingCost} - ${t.discount}`,
    ),
    check("orders_credited", sql`${t.credited} between 0 and ${t.total}`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    /** Variante zum Kaufzeitpunkt; null, wenn sie später gelöscht wurde */
    variantId: uuid(),
    sku: text().notNull(),
    title: text().notNull(),
    label: text().notNull().default(""),
    quantity: integer().notNull(),
    /** Stückpreis brutto in Cent */
    unitPrice: integer().notNull(),
    taxRate: integer().notNull(),
    /** Enthaltene Steuer der Zeile in Cent */
    taxAmount: integer().notNull(),
    lineTotal: integer().notNull(),
    /**
     * Anteil am Rabattcode (P2) in Cent, brutto; `taxAmount` ist schon auf `lineTotal - discount`
     * gerechnet. Grundlage für Teilerstattungen je Position.
     */
    discount: integer().notNull().default(0),
    /**
     * Abo-Position (Sprint S2): Plan und seine Bedingungen zum Kaufzeitpunkt. Aus ihnen entsteht
     * nach der ersten Zahlung der Vertrag. Fremdschlüssel in Migration 0055 –
     * ON DELETE SET NULL (selling_plan_id), die Bedingungen bleiben.
     */
    sellingPlanId: uuid(),
    subscriptionTerms: jsonb().$type<PlanTerms>(),
    /** Abo-Box (S7): gepackter Inhalt – sein Bestand ist gebucht, nicht der der Box */
    selection: jsonb().$type<BoxItem[]>(),
    /** Gratis-Geschenk eines Abo-Plans (S6): 0 €, kommt nicht zurück in den Korb */
    gift: boolean().notNull().default(false),
    /**
     * Einkaufspreis netto je Stück in Cent zum Kaufzeitpunkt (für Marge und Rohertrag); setzt der
     * Trigger `order_items_cost` (Migration 0114), null = unbekannt. `costEstimated`: nachträglich
     * mit dem EK vom Tag der Migration gefüllt, nicht beim Kauf festgehalten.
     */
    unitCost: integer(),
    costEstimated: boolean().notNull().default(false),
    /** Position beim Marktplatz (eBay lineItemId, Amazon orderItemId) – für Teilsendungen (L3) */
    channelLineId: text(),
    /**
     * Angebot je Charge (KI Automat Sprint 2): die Position kam aus diesem Angebot und wurde aus
     * seiner Charge gebucht. Fremdschlüssel in Migration 0126 (ON DELETE SET NULL).
     */
    batchOfferId: uuid(),
  },
  (t) => [
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "order_items_order_same_tenant",
    }).onDelete("cascade"),
    unique("order_items_id_tenant").on(t.id, t.tenantId),
    index().on(t.orderId),
    check(
      "order_items_amounts",
      sql`${t.quantity} > 0 and ${t.lineTotal} = ${t.unitPrice} * ${t.quantity} and ${t.discount} between 0 and ${t.lineTotal}`,
    ),
  ],
);

/**
 * Sendungen einer Bestellung (Versand ausbauen): erst bei Teillieferungen. Eine Bestellung, die in
 * einem Zug versendet wird, hat keine – dann gilt alles als mit `orders.shippedAt` versendet.
 * Hat sie Teilsendungen, legt der Versand des Rests die letzte an (`final`).
 */
export const shipments = pgTable(
  "shipments",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    orderId: uuid().notNull(),
    /** 1, 2, … je Bestellung */
    number: integer().notNull(),
    carrier: text(),
    trackingNumber: text(),
    /** Retouren-Sendungsnummer dieser Sendung (OTTO) */
    returnCarrier: text(),
    returnTrackingNumber: text(),
    /** Mit dieser Sendung war die Bestellung vollständig */
    final: boolean().notNull().default(false),
    /** Marktplatz-Bestellung (L3): wann diese Sendung an eBay bzw. Amazon gemeldet wurde */
    channelReportedAt: timestamp({ withTimezone: true }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.orderId, t.tenantId],
      foreignColumns: [orders.id, orders.tenantId],
      name: "shipments_order_same_tenant",
    }).onDelete("cascade"),
    unique("shipments_id_tenant").on(t.id, t.tenantId),
    uniqueIndex().on(t.orderId, t.number),
    index().on(t.tenantId),
    check("shipments_number", sql`${t.number} > 0`),
  ],
);

export const shipmentItems = pgTable(
  "shipment_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shipmentId: uuid().notNull(),
    orderItemId: uuid().notNull(),
    quantity: integer().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.shipmentId, t.tenantId],
      foreignColumns: [shipments.id, shipments.tenantId],
      name: "shipment_items_shipment_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.orderItemId, t.tenantId],
      foreignColumns: [orderItems.id, orderItems.tenantId],
      name: "shipment_items_item_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.shipmentId, t.orderItemId),
    index().on(t.orderItemId),
    index().on(t.tenantId),
    check("shipment_items_quantity", sql`${t.quantity} > 0`),
  ],
);
