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
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { variants, warehouses } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/*
 * Einkauf (Phase K): Lieferanten, Einkaufsdaten je Variante, Bestellungen beim Lieferanten mit
 * Wareneingang. Alles mit tenant_id und RLS (Migration 0102); zusammengesetzte Fremdschlüssel
 * halten Lieferant, Variante und Bestellung in derselben Firma.
 */

export const PURCHASE_STATUSES = ["draft", "ordered", "partial", "done", "cancelled"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    contactName: text().notNull().default(""),
    email: text(),
    phone: text().notNull().default(""),
    /** Unsere Kundennummer beim Lieferanten – steht in der Bestellung */
    customerNumber: text().notNull().default(""),
    /** Anschrift für das Bestell-PDF (alles freiwillig) */
    street: text().notNull().default(""),
    postalCode: text().notNull().default(""),
    city: text().notNull().default(""),
    country: text().notNull().default("DE"),
    /** Lieferzeit in Tagen (für das erwartete Lieferdatum) */
    leadTimeDays: integer(),
    notes: text().notNull().default(""),
    /** Eigene Bestellmail im Nachbestellen (M21); leer = Vorlage der Firma */
    orderMailSubject: text().notNull().default(""),
    orderMailBody: text().notNull().default(""),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("suppliers_id_tenant").on(t.id, t.tenantId),
    uniqueIndex("suppliers_name").on(t.tenantId, sql`lower(${t.name})`),
    check(
      "suppliers_values",
      sql`length(${t.name}) between 1 and 200 and (${t.leadTimeDays} is null or ${t.leadTimeDays} between 0 and 365)
        and (${t.email} is null or ${t.email} = lower(${t.email}))`,
    ),
  ],
);

/** Was ein Lieferant von einer Variante liefert: seine Artikelnummer, EK netto, Mindestmenge */
export const supplierItems = pgTable(
  "supplier_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    supplierId: uuid().notNull(),
    variantId: uuid().notNull(),
    supplierSku: text().notNull().default(""),
    /** Einkaufspreis netto in Cent je Stück; null = unbekannt */
    purchasePrice: integer(),
    /** Mindestbestellmenge bzw. Packungsgröße */
    minQuantity: integer().notNull().default(1),
    /**
     * Haltbarkeit bei Lieferung in Tagen (MHD minus Eingangstag, KI Automat Sprint 7): Obergrenze im
     * Bestellvorschlag für Ware mit Charge; null = aus den letzten Wareneingängen geschätzt
     */
    shelfLifeDays: integer(),
    /** Hauptlieferant der Variante – der Bestellvorschlag nimmt ihn */
    preferred: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.supplierId, t.tenantId],
      foreignColumns: [suppliers.id, suppliers.tenantId],
      name: "supplier_items_supplier_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "supplier_items_variant_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.supplierId, t.variantId),
    uniqueIndex("supplier_items_one_preferred")
      .on(t.variantId)
      .where(sql`${t.preferred}`),
    index().on(t.variantId),
    index().on(t.tenantId),
    check(
      "supplier_items_values",
      sql`(${t.purchasePrice} is null or ${t.purchasePrice} >= 0) and ${t.minQuantity} between 1 and 100000
        and (${t.shelfLifeDays} is null or ${t.shelfLifeDays} between 1 and 3650)`,
    ),
  ],
);

/**
 * Preishistorie der Einkaufsdaten (Lagerwert zum Stichtag): jede Änderung von EK oder
 * Hauptlieferant an `supplier_items` als neue Zeile, geschrieben vom Trigger. Nur anlegen und lesen
 * (Migration 0120); kein Fremdschlüssel auf Variante oder Einkaufsdaten, damit die Historie beim
 * Löschen stehen bleibt.
 */
export const supplierPriceHistory = pgTable(
  "supplier_price_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    supplierItemId: uuid().notNull(),
    variantId: uuid().notNull(),
    purchasePrice: integer(),
    preferred: boolean().notNull().default(false),
    /** Die Einkaufsdaten wurden gelöscht */
    removed: boolean().notNull().default(false),
    changedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.variantId, t.changedAt), index().on(t.tenantId)],
);

/** Bestellung beim Lieferanten; Nummer je Firma fortlaufend (angezeigt als „EK-1001“) */
export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    number: integer().notNull(),
    supplierId: uuid().notNull(),
    status: text().$type<PurchaseStatus>().notNull().default("draft"),
    /** Ziel-Lager für den Wareneingang; null = Standard-Lager */
    warehouseId: uuid(),
    note: text().notNull().default(""),
    expectedAt: date({ mode: "string" }),
    orderedAt: timestamp({ withTimezone: true }),
    /** Einkaufspreise im Bestell-PDF und in der Mail zeigen */
    showPrices: boolean().notNull().default(true),
    /** Zuletzt aus wawisys an den Lieferanten geschickt (Mail mit PDF) und an wen */
    sentAt: timestamp({ withTimezone: true }),
    sentTo: text(),
    /** „reorder“ = vom KI Automat angelegt (Nachbestellen, M21): nimmt die Mailvorlage */
    origin: text().$type<"manual" | "reorder">().notNull().default("manual"),
    /** Empfänger aus der Regel; null = Adresse des Lieferanten */
    mailTo: text(),
    /** Warum der KI Automat sie nicht verschicken konnte; leert sich beim Senden */
    sendError: text(),
    closedAt: timestamp({ withTimezone: true }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("purchase_orders_id_tenant").on(t.id, t.tenantId),
    check("purchase_orders_origin", sql`${t.origin} in ('manual', 'reorder')`),
    uniqueIndex().on(t.tenantId, t.number),
    // Ein Lieferant mit Bestellungen lässt sich nicht löschen (nur deaktivieren)
    foreignKey({
      columns: [t.supplierId, t.tenantId],
      foreignColumns: [suppliers.id, suppliers.tenantId],
      name: "purchase_orders_supplier_same_tenant",
    }),
    foreignKey({
      columns: [t.warehouseId],
      foreignColumns: [warehouses.id],
      name: "purchase_orders_warehouse",
    }).onDelete("set null"),
    index().on(t.tenantId, t.status),
    index().on(t.supplierId),
    check(
      "purchase_orders_status",
      sql`${t.status} in ('draft', 'ordered', 'partial', 'done', 'cancelled') and ${t.number} > 0`,
    ),
  ],
);

export const purchaseOrderLines = pgTable(
  "purchase_order_lines",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    purchaseOrderId: uuid().notNull(),
    /** null, wenn die Variante später gelöscht wurde – SKU und Titel bleiben */
    variantId: uuid(),
    sku: text().notNull(),
    title: text().notNull(),
    supplierSku: text().notNull().default(""),
    quantity: integer().notNull(),
    received: integer().notNull().default(0),
    /** EK netto je Stück in Cent; null = unbekannt */
    price: integer(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.purchaseOrderId, t.tenantId],
      foreignColumns: [purchaseOrders.id, purchaseOrders.tenantId],
      name: "purchase_order_lines_order_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId],
      foreignColumns: [variants.id],
      name: "purchase_order_lines_variant",
    }).onDelete("set null"),
    index().on(t.purchaseOrderId),
    index().on(t.variantId),
    index().on(t.tenantId),
    check(
      "purchase_order_lines_values",
      sql`${t.quantity} between 1 and 1000000 and ${t.received} between 0 and 10000000
        and (${t.price} is null or ${t.price} >= 0)`,
    ),
  ],
);

/**
 * Einstellungen zum Bestellvorschlag (Sprint K3), eine Zeile je Firma; fehlt sie, gilt der
 * Standard. `coverageDays`: wie lange die Ware nach dem Eintreffen reichen soll.
 */
export const purchaseSettings = pgTable(
  "purchase_settings",
  {
    tenantId: tenantId().primaryKey(),
    coverageDays: integer().notNull().default(28),
    /** Saisonfaktor aus dem Vorjahr im Bestellvorschlag (K7) */
    seasonal: boolean().notNull().default(true),
    updatedAt: updatedAt(),
  },
  (t) => [check("purchase_settings_coverage", sql`${t.coverageDays} between 7 and 180`)],
);

/**
 * Nachbestellen im KI Automat (Sprint M21): je Variante höchstens eine Regel. Erreicht der Bestand
 * den Mindestbestand (`variants.min_stock`) und ist nichts bestellt, entsteht eine Bestellung mit
 * der festen Menge – als Entwurf zur Freigabe oder sofort verschickt.
 */
export const reorderRules = pgTable(
  "reorder_rules",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    supplierId: uuid().notNull(),
    quantity: integer().notNull(),
    /** Abweichende Adresse; null = E-Mail des Lieferanten */
    email: text(),
    mode: text().$type<"approval" | "auto">().notNull().default("approval"),
    active: boolean().notNull().default(true),
    /** Warum die letzte Prüfung nichts anlegen konnte */
    lastError: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "reorder_rules_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.supplierId, t.tenantId],
      foreignColumns: [suppliers.id, suppliers.tenantId],
      name: "reorder_rules_supplier_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex("reorder_rules_variant").on(t.variantId),
    index().on(t.supplierId),
    index().on(t.tenantId),
    check(
      "reorder_rules_values",
      sql`${t.quantity} between 1 and 1000000 and ${t.mode} in ('approval', 'auto')
        and (${t.email} is null or ${t.email} = lower(${t.email}))`,
    ),
  ],
);

/** Nachbestellen je Firma: an/aus, Uhrzeit (Berlin), Mailvorlage, Tag der letzten Prüfung */
export const reorderSettings = pgTable(
  "reorder_settings",
  {
    tenantId: tenantId().primaryKey(),
    enabled: boolean().notNull().default(false),
    hour: integer().notNull().default(7),
    /** Leer = Standardtext */
    mailSubject: text().notNull().default(""),
    mailBody: text().notNull().default(""),
    lastRunOn: date({ mode: "string" }),
    updatedAt: updatedAt(),
  },
  (t) => [check("reorder_settings_hour", sql`${t.hour} between 0 and 23`)],
);
