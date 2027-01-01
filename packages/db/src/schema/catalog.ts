import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  smallint,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";
import type { BoxConfig } from "../box-rules.js";
import type { OfferStep } from "../offer-rules.js";
import type {
  ContentUnit,
  ExpiryType,
  ProductDelivery,
  ProductOption,
  ProductVideoKind,
} from "../catalog-rules.js";
import type { SeoFaqItem } from "../seo-rules.js";

/**
 * Artikel und Varianten (Sprint B1). Jede Tabelle trägt tenant_id mit RLS (Migration 0005).
 * Zusammengesetzte Fremdschlüssel (id, tenant_id) sorgen dafür, dass Varianten und Kategorien
 * immer zum selben Tenant gehören wie ihr Artikel – auch wenn die App sich irrt.
 */

export const categories = pgTable(
  "categories",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    slug: text().notNull(),
    position: integer().notNull().default(0),
    /** Nur für Mitglieder (S8): im Shop gesperrt, nicht in der Sitemap – gilt für alle Artikel darin */
    membersOnly: boolean().notNull().default(false),
    /** Kurze Einleitung unter der Überschrift (Sprint Q11), nur auf Seite 1 – reiner Text */
    intro: text().notNull().default(""),
    /** Ausführlicher Text unter den Artikeln (Sprint Q11), Format der Inhaltsseiten (# = H2, - , **, Links) */
    description: text().notNull().default(""),
    /** SEO-Bereich: eigener Seitentitel und Meta-Beschreibung; leer = automatisch */
    seoTitle: text().notNull().default(""),
    seoDescription: text().notNull().default(""),
    /** Hauptkeyword: soll in Titel, Beschreibung, Überschrift, Adresse und Text stehen */
    seoKeyword: text().notNull().default(""),
    /** GEO: häufige Fragen der Seite – sichtbar im Shop und als FAQPage (seo-rules.ts) */
    seoFaq: jsonb().$type<SeoFaqItem[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.slug),
    unique("categories_id_tenant").on(t.id, t.tenantId),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    title: text().notNull(),
    slug: text().notNull(),
    description: text().notNull().default(""),
    /** Marke des Herstellers für Suchmaschinen und Produktfeeds; leer = keine Angabe */
    brand: text().notNull().default(""),
    /** Herstellernummern (OE-Vergleichsnummern): sichtbar auf der Produktseite und suchbar */
    partNumbers: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Modelle und Typnummern der Geräte, zu denen der Artikel passt: sichtbar und suchbar */
    fitsModels: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Weitere Suchwörter für die Shopsuche, für Kunden unsichtbar (z. B. „Batterie“ beim Akku) */
    searchKeywords: text().notNull().default(""),
    /** SEO-Bereich: eigener Seitentitel und Meta-Beschreibung; leer = automatisch */
    seoTitle: text().notNull().default(""),
    seoDescription: text().notNull().default(""),
    /** Hauptkeyword: soll in Titel, Beschreibung, Überschrift, Adresse und Text stehen */
    seoKeyword: text().notNull().default(""),
    /** GEO: häufige Fragen der Seite – sichtbar im Shop und als FAQPage (seo-rules.ts) */
    seoFaq: jsonb().$type<SeoFaqItem[]>().notNull().default([]),
    /** Fremdschlüssel (category_id, tenant_id) in Migration 0005 – ON DELETE SET NULL (category_id) */
    categoryId: uuid(),
    /** Optionsgruppen; leer = Artikel ohne Varianten (genau eine Standard-Variante) */
    options: jsonb().$type<ProductOption[]>().notNull().default([]),
    active: boolean().notNull().default(true),
    /** Nur im Abo erhältlich, kein Einmalkauf (Sprint S1) */
    subscriptionOnly: boolean().notNull().default(false),
    /** Abo-Box (S7): kuratiert oder selbst zusammenstellen; null = normaler Artikel */
    box: jsonb().$type<BoxConfig>(),
    /** Lieferart (S8): ship = Versand mit Bestand, none = ohne Versand und Bestand (Mitgliedschaft) */
    delivery: text().$type<ProductDelivery>().notNull().default("ship"),
    /** Nur für Mitglieder (S8): im Shop gesperrt, nicht in der Sitemap; auch über die Kategorie */
    membersOnly: boolean().notNull().default(false),
    /**
     * Set (Phase J): ohne eigenen Bestand, lieferbar so oft wie seine Inhalte (set_components)
     * reichen; verkauft werden die Inhalte. Nur ohne Varianten, nie Box oder ohne Versand.
     */
    isSet: boolean().notNull().default(false),
    /**
     * Vorproduziert (Fertigung): Der Set-Inhalt (set_components) ist das Rezept, der Artikel hat
     * eigenen Bestand und wird wie normale Ware verkauft. Nie zugleich mit is_set.
     */
    assembled: boolean().notNull().default(false),
    /** Chargenpflicht (Phase M2): Wareneingang nur mit Charge und MHD */
    batchTracked: boolean().notNull().default(false),
    /** MHD im Shop zeigen (Sprint M3): Datum der Charge, die als Nächstes verkauft wird */
    showBestBefore: boolean().notNull().default(false),
    /** Art des Datums auf der Packung (KI Automat Sprint 1): MHD oder Verbrauchsdatum */
    expiryType: text().$type<ExpiryType>().notNull().default("best_before"),
    /** Restbestand für den KI Automat: dauerhafte Preissenkung um remnantPercent, Banner, Mail */
    remnant: boolean().notNull().default(false),
    remnantPercent: smallint().notNull().default(30),
    /** Wann der Automat den Preis gesenkt hat; null = noch nicht (kommt dann infrage) */
    remnantReducedAt: timestamp({ withTimezone: true }),
    /** Nie als Restposten (Sprint M15): der Automat schlägt den Artikel nicht selbst vor */
    remnantExcluded: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.slug),
    unique("products_id_tenant").on(t.id, t.tenantId),
    index().on(t.tenantId, t.categoryId),
    check("products_delivery", sql`${t.delivery} in ('ship', 'none')`),
    check("products_expiry_type", sql`${t.expiryType} in ('best_before', 'use_by')`),
    check("products_remnant_percent", sql`${t.remnantPercent} between 1 and 90`),
    check("products_set_or_assembled", sql`not (${t.isSet} and ${t.assembled})`),
  ],
);

export const variants = pgTable(
  "variants",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    sku: text().notNull(),
    ean: text(),
    /** Gewählter Wert je Optionsgruppe, z. B. { "Größe": "M", "Farbe": "Blau" } */
    optionValues: jsonb().$type<Record<string, string>>().notNull().default({}),
    /** Bruttopreis in Cent – nie als Gleitkommazahl rechnen */
    priceGross: integer().notNull(),
    taxRate: integer().notNull(),
    /** Mindestbestand: ab hier (≤) erscheint die Variante in der Warnliste. null = keine Warnung */
    minStock: integer(),
    /** Zielbestand für den Bestellvorschlag (Phase K): bis hierhin auffüllen; null = 2 × Mindestbestand */
    targetStock: integer(),
    /** Versandgewicht in Gramm (P1, Etiketten); null = Standardgewicht aus dem Versand-Zugang */
    weight: integer(),
    /** Inhalt für den Grundpreis (KI Automat Sprint 1): Tausendstel von contentUnit, z. B. 250 g = 250000 */
    contentAmount: integer(),
    contentUnit: text().$type<ContentUnit>(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "variants_product_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.tenantId, t.sku),
    unique("variants_id_tenant").on(t.id, t.tenantId),
    index().on(t.productId),
    check("variants_price_non_negative", sql`${t.priceGross} >= 0`),
    check("variants_tax_rate", sql`${t.taxRate} in (19, 7, 0)`),
    check("variants_weight", sql`${t.weight} is null or ${t.weight} between 0 and 1000000`),
    check("variants_min_stock", sql`${t.minStock} is null or ${t.minStock} >= 0`),
    check("variants_target_stock", sql`${t.targetStock} is null or ${t.targetStock} >= 0`),
    check(
      "variants_content",
      sql`(${t.contentAmount} is null) = (${t.contentUnit} is null) and (${t.contentAmount} is null or ${t.contentAmount} between 1 and 1000000000) and (${t.contentUnit} is null or ${t.contentUnit} in ('g','kg','ml','l','m','m2'))`,
    ),
    check("variants_ean_digits", sql`${t.ean} is null or ${t.ean} ~ '^[0-9]{8}$|^[0-9]{12,14}$'`),
  ],
);

/**
 * Produktbilder (Sprint B2). Dateien liegen im Speicher als <base_path>-<breite>.avif/.webp
 * (packages/media). Optional einer Variante zugeordnet – Fremdschlüssel (variant_id, tenant_id)
 * in Migration 0007 mit ON DELETE SET NULL (variant_id): Das Bild bleibt beim Artikel.
 */
export const productImages = pgTable(
  "product_images",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    variantId: uuid(),
    basePath: text().notNull(),
    /** Erzeugte Breiten, aufsteigend */
    widths: integer().array().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    alt: text().notNull().default(""),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "product_images_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.position),
  ],
);

/**
 * Videos der Artikelgalerie (Sprint Q10, Len 31.12.). Eigene Tabelle, damit Feeds und Marktplätze,
 * die `product_images` lesen, nie ein Video als Bild bekommen. `position` teilt sich die Reihe mit
 * den Bildern (eine Galerie, frei sortierbar; das Titelbild bleibt ein Bild).
 * YouTube/Vimeo: nur die ID, geladen wird erst nach dem Tipp (Zwei-Klick). Eigene Datei: `path`
 * mit Endung .mp4/.webm im Speicher. RLS in Migration 0147.
 */
export const productVideos = pgTable(
  "product_videos",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    kind: text().$type<ProductVideoKind>().notNull(),
    /** YouTube- bzw. Vimeo-ID */
    externalId: text(),
    /** Eigene Datei, relativ im Speicher */
    path: text(),
    size: integer(),
    /** Beschreibung für Screenreader und Suchmaschinen */
    title: text().notNull().default(""),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "product_videos_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.position),
    check(
      "product_videos_source",
      sql`(${t.kind} in ('youtube', 'vimeo') and ${t.externalId} is not null and ${t.path} is null)
        or (${t.kind} = 'file' and ${t.path} is not null and ${t.externalId} is null)`,
    ),
  ],
);

/**
 * Lager (Len, 02.11.): Jede Firma hat mindestens eins („Hauptlager“, Standard). `sellable` = sein
 * Bestand zählt im Shop; Verkäufe buchen erst vom Standard-Lager, dann der Reihe nach. RLS und
 * Trigger in Migration 0087.
 */
export const warehouses = pgTable(
  "warehouses",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    street: text().notNull().default(""),
    postalCode: text().notNull().default(""),
    city: text().notNull().default(""),
    country: text().notNull().default("DE"),
    sellable: boolean().notNull().default(true),
    isDefault: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("warehouses_id_tenant").on(t.id, t.tenantId),
    uniqueIndex("warehouses_name").on(t.tenantId, sql`lower(${t.name})`),
    uniqueIndex("warehouses_one_default")
      .on(t.tenantId)
      .where(sql`${t.isDefault}`),
  ],
);

/**
 * Charge mit Mindesthaltbarkeitsdatum (Phase M2) je Variante und Lager. Den Bestand führt der
 * Trigger apply_stock_movement aus Buchungen mit `batch_id`; Bestand ohne Charge ist der Rest
 * des Lagerbestands. `counted` = zählt im Shop-Bestand (false ab dem Tag nach dem MHD, setzt
 * refresh_batch_expiry()). RLS und Trigger in Migration 0109.
 */
export const stockBatches = pgTable(
  "stock_batches",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    warehouseId: uuid().notNull(),
    number: text().notNull(),
    bestBefore: date({ mode: "string" }),
    onHand: integer().notNull().default(0),
    counted: boolean().notNull().default(true),
    /** Gesperrt (Rückruf, M3): zählt nicht im Shop-Bestand und wird nicht verkauft */
    blockedAt: timestamp({ withTimezone: true }),
    /**
     * Im Angebot bis einschließlich (KI Automat Sprint 2): zählt bis dahin nicht im normalen
     * Shop-Bestand, verkauft wird sie nur über das Angebot (batch_offers)
     */
    offerUntil: date({ mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("stock_batches_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "stock_batches_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.warehouseId, t.tenantId],
      foreignColumns: [warehouses.id, warehouses.tenantId],
      name: "stock_batches_warehouse_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex("stock_batches_number").on(t.variantId, t.warehouseId, sql`lower(${t.number})`),
    index().on(t.tenantId, t.bestBefore),
    check("stock_batches_not_negative", sql`${t.onHand} >= 0`),
    check("stock_batches_number_length", sql`char_length(${t.number}) between 1 and 40`),
  ],
);

/**
 * Fertigung (vorproduzierte Sets): `assemble` baut `quantity` Stück der Variante aus ihrem Rezept
 * (set_components) im Lager zusammen, `disassemble` zerlegt Stück einer Fertigung (`sourceId`)
 * wieder. Die Buchungen stehen im Lagerjournal mit `production_id`. Nur anhängen (Migration 0134).
 */
export const productions = pgTable(
  "productions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    warehouseId: uuid().notNull(),
    kind: text().$type<"assemble" | "disassemble">().notNull(),
    quantity: integer().notNull(),
    /** Beim Zerlegen: die Fertigung, deren Stück zerlegt werden */
    sourceId: uuid(),
    /** Charge der Fertigware (bei Chargenpflicht) */
    batchId: uuid(),
    note: text().notNull().default(""),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("productions_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "productions_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.warehouseId, t.tenantId],
      foreignColumns: [warehouses.id, warehouses.tenantId],
      name: "productions_warehouse_same_tenant",
    }),
    foreignKey({
      columns: [t.sourceId, t.tenantId],
      foreignColumns: [t.id, t.tenantId],
      name: "productions_source_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.batchId, t.tenantId],
      foreignColumns: [stockBatches.id, stockBatches.tenantId],
      name: "productions_batch_same_tenant",
    }),
    index().on(t.variantId, t.createdAt),
    index().on(t.sourceId),
    index().on(t.tenantId),
    check("productions_kind", sql`${t.kind} in ('assemble', 'disassemble')`),
    check("productions_quantity", sql`${t.quantity} between 1 and 10000`),
    check("productions_source", sql`(${t.kind} = 'disassemble') = (${t.sourceId} is not null)`),
  ],
);

/**
 * Lagerjournal (Sprint B3). Jede Bestandsänderung ist eine Zeile, nichts wird überschrieben.
 * Die App darf nur einfügen (UPDATE/DELETE entzogen, Migration 0009); den aktuellen Bestand
 * führt ein Trigger in stock_levels.
 */
export const stockReasonEnum = pgEnum("stock_reason", [
  "receipt", // Wareneingang (+)
  "correction", // Korrektur, z. B. nach Inventur (±)
  "shrinkage", // Schwund, Bruch (−)
  "sale", // Verkauf (−), ab Sprint C3
  "cancellation", // Storno einer Bestellung (+), ab Sprint C4
  "transfer", // Umbuchung zwischen zwei Lagern (± je Lager)
  "return", // Rücksendung nach dem Versand (+), ab Sprint C8
  "production", // Fertigung (±): Inhalte −, Fertigware +; beim Zerlegen umgekehrt
]);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    /** Lager der Buchung (seit Migration 0087; alte Buchungen gehören zum Hauptlager) */
    warehouseId: uuid().notNull(),
    quantity: integer().notNull(),
    reason: stockReasonEnum().notNull(),
    note: text().notNull().default(""),
    /** Bestellung, die die Buchung ausgelöst hat (Fremdschlüssel ab Sprint C3) */
    orderId: uuid(),
    /** Charge (M2); null = Bestand ohne Charge */
    batchId: uuid(),
    /** Fertigung, zu der die Buchung gehört (Inhalte und Fertigware) */
    productionId: uuid(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "stock_movements_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.warehouseId, t.tenantId],
      foreignColumns: [warehouses.id, warehouses.tenantId],
      name: "stock_movements_warehouse_same_tenant",
    }),
    foreignKey({
      columns: [t.batchId, t.tenantId],
      foreignColumns: [stockBatches.id, stockBatches.tenantId],
      name: "stock_movements_batch_same_tenant",
    }),
    // Beim Löschen der Fertigung (mit dem Artikel) nur den Verweis leeren – die Migration setzt
    // dafür SET NULL ("production_id"), die Buchungen der Inhalte bleiben
    foreignKey({
      columns: [t.productionId, t.tenantId],
      foreignColumns: [productions.id, productions.tenantId],
      name: "stock_movements_production_same_tenant",
    }).onDelete("set null"),
    index().on(t.batchId),
    index().on(t.productionId),
    index().on(t.variantId, t.createdAt),
    index().on(t.orderId),
    // Als Text verglichen: Ein neuer Enum-Wert darf in derselben Migration nicht benutzt werden
    check(
      "stock_movements_sign",
      sql`(${t.reason}::text in ('receipt', 'cancellation', 'return') and ${t.quantity} > 0)
        or (${t.reason}::text in ('shrinkage', 'sale') and ${t.quantity} < 0)
        or (${t.reason}::text in ('correction', 'transfer', 'production') and ${t.quantity} <> 0)`,
    ),
  ],
);

/**
 * Bestand je Variante und Lager = Summe des Journals dieses Lagers. Nur der Trigger schreibt hier.
 */
export const warehouseStock = pgTable(
  "warehouse_stock",
  {
    variantId: uuid().notNull(),
    warehouseId: uuid().notNull(),
    tenantId: tenantId(),
    onHand: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.variantId, t.warehouseId] }),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "warehouse_stock_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.warehouseId, t.tenantId],
      foreignColumns: [warehouses.id, warehouses.tenantId],
      name: "warehouse_stock_warehouse_same_tenant",
    }).onDelete("cascade"),
    index().on(t.warehouseId),
    check("warehouse_stock_not_negative", sql`${t.onHand} >= 0`),
  ],
);

/**
 * Verkaufbarer Bestand je Variante = Summe der Lager mit `sellable`. Shop, Warenkorb und Feeds
 * lesen nur hier. Nur der Trigger schreibt hier.
 */
export const stockLevels = pgTable(
  "stock_levels",
  {
    variantId: uuid().primaryKey(),
    tenantId: tenantId(),
    onHand: integer().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "stock_levels_variant_same_tenant",
    }).onDelete("cascade"),
    check("stock_levels_not_negative", sql`${t.onHand} >= 0`),
  ],
);

/**
 * Lagerplatz je Variante und Lager (Phase M1), z. B. „A-03-2“. Packliste und Wareneingang
 * sortieren danach. Kein Eintrag = kein Lagerplatz. RLS in Migration 0108.
 */
export const stockBins = pgTable(
  "stock_bins",
  {
    variantId: uuid().notNull(),
    warehouseId: uuid().notNull(),
    tenantId: tenantId(),
    bin: text().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.variantId, t.warehouseId] }),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "stock_bins_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.warehouseId, t.tenantId],
      foreignColumns: [warehouses.id, warehouses.tenantId],
      name: "stock_bins_warehouse_same_tenant",
    }).onDelete("cascade"),
    index().on(t.warehouseId, t.bin),
    check("stock_bins_bin", sql`char_length(${t.bin}) between 1 and 40`),
  ],
);

/**
 * Inhalt einer kuratierten Box je Liefermonat (S7), vom Händler vorausgeplant. Gebucht wird der
 * Bestand dieser Varianten. RLS in Migration 0069.
 */
export const boxContents = pgTable(
  "box_contents",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    /** JJJJ-MM (Berliner Kalender) */
    month: text().notNull(),
    variantId: uuid().notNull(),
    quantity: integer().notNull(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "box_contents_product_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "box_contents_variant_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.productId, t.month, t.variantId),
    index().on(t.tenantId),
    check(
      "box_contents_values",
      sql`${t.quantity} between 1 and 99 and ${t.month} ~ '^[0-9]{4}-[0-9]{2}$'`,
    ),
  ],
);

/**
 * Inhalt eines Sets (Phase J, Verkaufsstückliste): je Set-Variante die enthaltenen Varianten mit
 * Menge. Das Set hat keinen eigenen Bestand; gebucht wird der der Inhalte. RLS in Migration 0101.
 */
export const setComponents = pgTable(
  "set_components",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    setVariantId: uuid().notNull(),
    variantId: uuid().notNull(),
    quantity: integer().notNull(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.setVariantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "set_components_set_same_tenant",
    }).onDelete("cascade"),
    // Cascade, damit Firma löschen (und Aufräumen) Set und Inhalt in einem Zug entfernt – ein
    // Fremdschlüssel ohne Cascade scheitert dort an der Reihenfolge. Dass ein Inhalt nicht
    // gelöscht wird, solange ein Set ihn enthält, prüft der Code (assertNotInSet).
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "set_components_variant_same_tenant",
    }).onDelete("cascade"),
    uniqueIndex().on(t.setVariantId, t.variantId),
    index().on(t.variantId),
    index().on(t.tenantId),
    check(
      "set_components_values",
      sql`${t.quantity} between 1 and 999 and ${t.setVariantId} <> ${t.variantId}`,
    ),
  ],
);

/**
 * Dateien digitaler Artikel (S8 Schritt 3). Ohne `releasedAt` gehören sie zum Artikel (jeder Kauf
 * bekommt sie), mit Datum sind sie eine Ausgabe – im Abo bekommt sie, wessen bezahlte Lieferung
 * den Tag abdeckt (packages/db/src/queries/downloads.ts). Die Datei liegt ohne Endung im Speicher
 * und ist damit nicht über /media erreichbar. RLS in Migration 0072.
 */
export const productFiles = pgTable(
  "product_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    /** Anzeigename, z. B. „Ausgabe November 2026“ */
    name: text().notNull(),
    /** Dateiname beim Herunterladen */
    fileName: text().notNull(),
    /** Relativ zu STORAGE_DIR */
    path: text().notNull(),
    size: integer().notNull(),
    mime: text().notNull(),
    /** Ausgabe ab diesem Zeitpunkt; null = gehört zum Artikel */
    releasedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "product_files_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.releasedAt),
    index().on(t.tenantId),
    uniqueIndex().on(t.path),
    check("product_files_size", sql`${t.size} > 0 and ${t.size} <= 200 * 1024 * 1024`),
  ],
);

/**
 * Rückruf einer Charge (Sprint M3): Betreff und Text, wie sie an die Käufer gingen, wie viele
 * Adressen angeschrieben und wie viele Marktplatz-Bestellungen nur gelistet wurden. Ein Nachweis:
 * die App-Rolle legt an und liest, ändert und löscht nicht (Migration 0119).
 */
export const batchRecalls = pgTable(
  "batch_recalls",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    batchId: uuid().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    recipients: integer().notNull(),
    marketplace: integer().notNull().default(0),
    sentBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("batch_recalls_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.batchId, t.tenantId],
      foreignColumns: [stockBatches.id, stockBatches.tenantId],
      name: "batch_recalls_batch_same_tenant",
    }).onDelete("cascade"),
    index().on(t.batchId),
    index().on(t.tenantId),
    check(
      "batch_recalls_values",
      sql`char_length(${t.subject}) between 1 and 200 and char_length(${t.body}) between 1 and 10000`,
    ),
  ],
);

/**
 * Preisverlauf (KI Automat Sprint 1): jede Änderung von variants.price_gross als Zeile, geschrieben
 * vom Trigger record_price_history (Migration 0124). Grundlage für den niedrigsten Preis der
 * letzten 30 Tage (PAngV § 11). Die App liest nur; ändern und löschen darf sie nicht.
 */
export const priceHistory = pgTable(
  "price_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    priceGross: integer().notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "price_history_variant_same_tenant",
    }).onDelete("cascade"),
    index().on(t.variantId, t.validFrom),
  ],
);

/**
 * Angebot für genau eine Charge (KI Automat Sprint 2). Die ganze Charge ist Angebot: solange es
 * läuft, steht `stock_batches.offer_until` und die Charge zählt nicht im normalen Bestand. Der
 * Rabatt fällt in Stufen nach der Restlaufzeit (`steps`), verkauft wird bis `ends_on`.
 * Ende: `ends_on` vorbei, Charge leer oder `ended_at` (von Hand).
 */
export const batchOffers = pgTable(
  "batch_offers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    batchId: uuid().notNull(),
    variantId: uuid().notNull(),
    steps: jsonb().$type<OfferStep[]>().notNull(),
    /** Letzter Verkaufstag (JJJJ-MM-TT, Deutschland) */
    endsOn: date({ mode: "string" }).notNull(),
    /** Von Hand beendet */
    endedAt: timestamp({ withTimezone: true }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("batch_offers_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.batchId, t.tenantId],
      foreignColumns: [stockBatches.id, stockBatches.tenantId],
      name: "batch_offers_batch_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "batch_offers_variant_same_tenant",
    }).onDelete("cascade"),
    index().on(t.variantId),
    index().on(t.batchId),
  ],
);

/**
 * Rabattaktion (Sprint M20): ein befristeter Rabatt auf viele Artikel – eine Kategorie, eine Marke
 * oder eine Auswahl. Die Artikel stehen beim Anlegen fest; jeder bekommt beim Start seinen eigenen
 * Rabatt in `product_sales`. `slug` ist die Adresse der Aktionsseite im Shop (/aktion/…).
 */
export const salePromotions = pgTable(
  "sale_promotions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    slug: text().notNull(),
    /** Name der Aktion, z. B. „Kekse“ – im Banner „20 % auf Kekse“ */
    title: text().notNull(),
    scope: text().$type<"category" | "brand" | "selection">().notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("sale_promotions_id_tenant").on(t.id, t.tenantId),
    unique("sale_promotions_slug").on(t.tenantId, t.slug),
    check("sale_promotions_scope_value", sql`${t.scope} in ('category', 'brand', 'selection')`),
    check("sale_promotions_title", sql`char_length(${t.title}) between 1 and 80`),
  ],
);

/** Artikel einer Rabattaktion, festgelegt beim Anlegen */
export const salePromotionProducts = pgTable(
  "sale_promotion_products",
  {
    tenantId: tenantId(),
    promotionId: uuid().notNull(),
    productId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.promotionId, t.productId] }),
    foreignKey({
      columns: [t.promotionId, t.tenantId],
      foreignColumns: [salePromotions.id, salePromotions.tenantId],
      name: "sale_promotion_products_promotion_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "sale_promotion_products_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId),
  ],
);

/**
 * Befristeter Rabatt auf einen Artikel (Sprint M19, Len 31.12.: „Nur im eigenen Shop“). Der normale
 * Preis bleibt stehen; von `starts_at` bis `ends_at` (Mitternacht nach dem letzten Tag `ends_on`)
 * rechnen Shop, Warenkorb und Kasse mit dem Preis aus `product_sale_prices`. Danach gilt ohne
 * Zutun wieder der normale Preis. Marktplätze bleiben beim normalen Preis.
 * Ende vorher: `ended_at` mit Grund (von Hand, Prüfung nicht bestanden, alles angehalten).
 */
export const productSales = pgTable(
  "product_sales",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    percent: integer().notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    /** Letzter Angebotstag (JJJJ-MM-TT, Deutschland) – für Anzeige „Angebot bis …“ */
    endsOn: date({ mode: "string" }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    endReason: text().$type<"manual" | "check" | "stopped">(),
    /** Teil einer Rabattaktion (Sprint M20); null = einzelner Artikel */
    promotionId: uuid(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("product_sales_id_tenant").on(t.id, t.tenantId),
    foreignKey({
      columns: [t.promotionId, t.tenantId],
      foreignColumns: [salePromotions.id, salePromotions.tenantId],
      name: "product_sales_promotion_same_tenant",
    }).onDelete("set null"),
    index().on(t.promotionId),
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "product_sales_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId, t.endsAt),
    check(
      "product_sales_values",
      sql`${t.percent} between 1 and 90 and ${t.endsAt} > ${t.startsAt}
        and (${t.endReason} is null or ${t.endReason} in ('manual', 'check', 'stopped'))`,
    ),
  ],
);

/**
 * Preise eines befristeten Rabatts je Variante, beim Start festgehalten: `reference` = niedrigster
 * Preis der letzten 30 Tage (PAngV § 11, frühere Rabatte eingerechnet), `price` = Rabattpreis.
 */
export const productSalePrices = pgTable(
  "product_sale_prices",
  {
    tenantId: tenantId(),
    saleId: uuid().notNull(),
    variantId: uuid().notNull(),
    price: integer().notNull(),
    reference: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.saleId, t.variantId] }),
    foreignKey({
      columns: [t.saleId, t.tenantId],
      foreignColumns: [productSales.id, productSales.tenantId],
      name: "product_sale_prices_sale_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "product_sale_prices_variant_same_tenant",
    }).onDelete("cascade"),
    index().on(t.variantId),
    check("product_sale_prices_values", sql`${t.price} > 0 and ${t.price} <= ${t.reference}`),
  ],
);
