import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { variants } from "./catalog.js";
import { tenantId } from "./tenant.js";

/*
 * Marktplätze (Phase N, docs/MARKTPLAETZE.md): eBay und Amazon in denselben Tabellen, der Kanal
 * ist eine Spalte. RLS in Migration 0110, Amazon kam mit 0111 dazu.
 */

export type MarketplaceChannel = "ebay" | "amazon";
export const MARKETPLACE_CHANNELS = ["ebay", "amazon"] as const;

/** Einstellungen der Verbindung, die der Händler in wawisys wählt */
export interface MarketplaceSettings {
  /** Geschäftsrichtlinien bei eBay (Versand, Zahlung, Rücknahme) */
  fulfillmentPolicyId?: string | null;
  paymentPolicyId?: string | null;
  returnPolicyId?: string | null;
  /** Lager-Standort bei eBay, legt wawisys aus der Firmenadresse an */
  merchantLocationKey?: string | null;
}

/**
 * Verbindung einer Firma zu einem Marktplatz. Das Erneuerungs-Token liegt verschlüsselt
 * (secret-box); das kurzlebige Zugangs-Token holt die App bei Bedarf und hält es nur im Speicher.
 */
export const marketplaceConnections = pgTable(
  "marketplace_connections",
  {
    tenantId: tenantId(),
    channel: text().$type<MarketplaceChannel>().notNull(),
    /** Konto beim Marktplatz (eBay: userId und Mitgliedsname; Amazon: Selling-Partner-ID und Shop) */
    accountId: text().notNull(),
    accountName: text().notNull().default(""),
    refreshTokenEncrypted: text().notNull(),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    settings: jsonb().$type<MarketplaceSettings>().notNull().default({}),
    /** Bestellungen bis hierhin abgeholt (Änderungsdatum beim Marktplatz) */
    ordersSyncedAt: timestamp({ withTimezone: true }),
    lastSyncAt: timestamp({ withTimezone: true }),
    /** Letzter Fehler beim Abgleich, für den Händler formuliert; null = alles gut */
    lastError: text(),
    connectedAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.channel] }),
    check("marketplace_connections_channel", sql`${t.channel} in ('ebay', 'amazon')`),
    index().on(t.channel, t.accountId),
  ],
);

export type ListingStatus = "draft" | "active" | "ended" | "error";

/**
 * Angebot einer Variante auf einem Marktplatz. `pushedQuantity` und `pushedPrice` halten fest,
 * was zuletzt übertragen wurde – der Abgleich schickt nur, was sich seitdem geändert hat.
 */
export const marketplaceListings = pgTable(
  "marketplace_listings",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    channel: text().$type<MarketplaceChannel>().notNull(),
    variantId: uuid().notNull(),
    /** eBay: Blatt-Kategorie im Baum EBAY_DE; Amazon: ASIN des vorhandenen Produkts */
    categoryId: text().notNull(),
    /** eBay: Pfad der Kategorie; Amazon: Produktname bei Amazon */
    categoryName: text().notNull().default(""),
    /** Preis auf dem Marktplatz in Cent brutto; null = Shop-Preis */
    price: integer(),
    /** Artikelmerkmale, z. B. { "Marke": ["Acme"] } */
    aspects: jsonb().$type<Record<string, string[]>>().notNull().default({}),
    status: text().$type<ListingStatus>().notNull().default("draft"),
    /** eBay: Angebots-ID; Amazon: die SKU, sobald Amazon das Angebot angenommen hat */
    offerId: text(),
    listingId: text(),
    pushedQuantity: integer(),
    pushedPrice: integer(),
    pushedAt: timestamp({ withTimezone: true }),
    error: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("marketplace_listings_variant").on(t.tenantId, t.channel, t.variantId),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "marketplace_listings_variant_same_tenant",
    }).onDelete("cascade"),
    check("marketplace_listings_channel", sql`${t.channel} in ('ebay', 'amazon')`),
    check("marketplace_listings_status", sql`${t.status} in ('draft', 'active', 'ended', 'error')`),
    check("marketplace_listings_price", sql`${t.price} is null or ${t.price} > 0`),
    check("marketplace_listings_category", sql`char_length(${t.categoryId}) between 1 and 20`),
  ],
);
