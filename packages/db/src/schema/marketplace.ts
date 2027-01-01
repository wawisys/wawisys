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
 * Marktplätze (Phase N, docs/MARKTPLAETZE.md): eBay, Amazon und OTTO in denselben Tabellen, der
 * Kanal ist eine Spalte. RLS in Migration 0110, Amazon kam mit 0111 dazu, OTTO mit 0135.
 */

export type MarketplaceChannel = "ebay" | "amazon" | "otto";
export const MARKETPLACE_CHANNELS = ["ebay", "amazon", "otto"] as const;

/** Wirtschaftsakteur für die Produktsicherheit (GPSR) bzw. Lebensmittelunternehmer bei OTTO */
export interface ProductSafetyContact {
  name: string;
  /** Vollständige Anschrift in einer Zeile: Straße, PLZ, Ort, Land */
  address: string;
  /** ISO-3166 Alpha-2, z. B. DE */
  regionCode: string;
  email: string;
  url: string;
  phone: string;
  role: "MANUFACTURER" | "DISTRIBUTOR";
}

/** Angaben zum Angebot, die nicht in Kategorie, Preis und Merkmale passen (OTTO) */
export interface ListingDetails {
  /** Marke aus OTTOs Markenliste */
  brandId?: string;
  brandName?: string;
  /** Hersteller bzw. Verantwortlicher für diesen Artikel; fehlt = Vorgabe aus den Einstellungen */
  safety?: ProductSafetyContact | null;
  /** Laufende Übertragung bei OTTO (Products V5 arbeitet asynchron) */
  taskId?: string | null;
  /** Preis (Cent), der mit dieser Übertragung ging – bis OTTO sie annimmt, kann er sich ändern */
  taskPrice?: number | null;
  /** eBay: Variantengruppe (inventoryItemGroupKey = Artikel-ID); fehlt = Einzelangebot */
  groupKey?: string | null;
}

/** Einstellungen der Verbindung, die der Händler in wawisys wählt */
export interface MarketplaceSettings {
  /** Befristete Rabatte aus dem Shop übertragen (Sprint N12); fehlt = normaler Preis bleibt */
  sales?: boolean;
  /** Geschäftsrichtlinien bei eBay (Versand, Zahlung, Rücknahme) */
  fulfillmentPolicyId?: string | null;
  paymentPolicyId?: string | null;
  returnPolicyId?: string | null;
  /** Lager-Standort bei eBay, legt wawisys aus der Firmenadresse an */
  merchantLocationKey?: string | null;
  /** OTTO: Versandprofil für alle Angebote */
  shippingProfileId?: string | null;
  /** OTTO: Hersteller bzw. Verantwortlicher (GPSR) als Vorgabe für alle Angebote */
  productSafety?: ProductSafetyContact | null;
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
    /**
     * Konto beim Marktplatz (eBay: userId und Mitgliedsname; Amazon: Selling-Partner-ID und Shop;
     * OTTO: Installations-ID der App und Partner-ID)
     */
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
    check("marketplace_connections_channel", sql`${t.channel} in ('ebay', 'amazon', 'otto')`),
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
    /** eBay: Blatt-Kategorie im Baum EBAY_DE; Amazon: ASIN des vorhandenen Produkts; OTTO: Kategorie */
    categoryId: text().notNull(),
    /** eBay: Pfad der Kategorie; Amazon: Produktname bei Amazon; OTTO: Kategoriegruppe */
    categoryName: text().notNull().default(""),
    /** Preis auf dem Marktplatz in Cent brutto; null = Shop-Preis */
    price: integer(),
    /** Artikelmerkmale, z. B. { "Marke": ["Acme"] } */
    aspects: jsonb().$type<Record<string, string[]>>().notNull().default({}),
    /** OTTO: Marke, Hersteller, laufende Übertragung */
    details: jsonb().$type<ListingDetails>().notNull().default({}),
    status: text().$type<ListingStatus>().notNull().default("draft"),
    /** eBay: Angebots-ID; Amazon und OTTO: die SKU, sobald der Marktplatz das Angebot angenommen hat */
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
    check("marketplace_listings_channel", sql`${t.channel} in ('ebay', 'amazon', 'otto')`),
    check("marketplace_listings_status", sql`${t.status} in ('draft', 'active', 'ended', 'error')`),
    check("marketplace_listings_price", sql`${t.price} is null or ${t.price} > 0`),
    // OTTO-Kategorien sind Namen („Kaffeevollautomat“), eBay und Amazon kurze Nummern
    check("marketplace_listings_category", sql`char_length(${t.categoryId}) between 1 and 120`),
  ],
);
