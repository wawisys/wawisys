import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import type { Role } from "../roles.js";
import { createdAt, updatedAt } from "./columns.js";
import type { SeoFaqItem, SiteVerification } from "../seo-rules.js";

/** regular = Regelbesteuerung, small_business = Kleinunternehmer nach § 19 UStG */
export const taxModeEnum = pgEnum("tax_mode", ["regular", "small_business"]);
/** draft = Wartungsmodus (Pflichtseiten fehlen), live = öffentlich */
export const shopStatusEnum = pgEnum("shop_status", ["draft", "live"]);
export const dnsStatusEnum = pgEnum("dns_status", ["pending", "verified", "failed"]);
export const sslStatusEnum = pgEnum("ssl_status", ["pending", "active", "failed"]);

/**
 * Mandanten-Spalte für jede fachliche Tabelle. Die RLS-Policy dazu steht in der Migration
 * 0001_rls.sql; der Test `rls.db.test.ts` schlägt fehl, wenn eine Tabelle mit tenant_id ohne
 * RLS bleibt.
 */
export const tenantId = () =>
  uuid()
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });

/** Wurzel der Mandantentrennung. RLS: nur die eigene Zeile (id = app.tenant_id). */
export const tenants = pgTable(
  "tenants",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    /** „free“: Tarif kommt aus einem Abo (subscriptions); „internal“: Demo und nordfaden, kostenlos */
    plan: text().$type<"free" | "internal">().notNull().default("free"),
    taxMode: taxModeEnum().notNull().default("regular"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("tenants_slug_format", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'`),
    check("tenants_plan", sql`${t.plan} in ('free', 'internal')`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    tenantId: tenantId(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Rolle aus src/roles.ts (Inhaber, Verwaltung, Lager, Versand, Buchhaltung, Kundenservice) */
    role: text().$type<Role>().notNull().default("admin"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.userId] }),
    index().on(t.userId),
    check(
      "memberships_role",
      sql`${t.role} in ('owner', 'admin', 'warehouse', 'shipping', 'accounting', 'support')`,
    ),
  ],
);

/** Firmenprofil (1:1 zum Tenant): Absender auf Rechnungen und Impressum-Vorlage. */
export const companyProfiles = pgTable("company_profiles", {
  tenantId: tenantId().primaryKey(),
  legalName: text().notNull(),
  street: text(),
  postalCode: text(),
  city: text(),
  country: text().notNull().default("DE"),
  email: text(),
  phone: text(),
  vatId: text(),
  taxNumber: text(),
  bankAccountHolder: text(),
  iban: text(),
  bic: text(),
  /** Pfad im Speicher (STORAGE_DIR), öffentlich unter /media/… */
  logoPath: text(),
  updatedAt: updatedAt(),
});

/** Ein Shop pro Tenant im MVP; Slug ergibt <slug>.wawisys.com. */
export const shops = pgTable(
  "shops",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    slug: text().notNull(),
    status: shopStatusEnum().notNull().default("draft"),
    /** Veröffentlichtes Design (theme.ts) */
    themeSettings: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Entwurf (Phase G): im Admin oder von Claude bearbeitet, live erst nach dem Veröffentlichen */
    themeDraft: jsonb().$type<Record<string, unknown>>(),
    themeDraftUpdatedAt: timestamp({ withTimezone: true }),
    /** Claude hat den offenen Entwurf (mit)gestaltet – Hinweis im Admin und in der Version */
    themeDraftByClaude: boolean().notNull().default(false),
    /** Wer hat den offenen Entwurf wann geändert (queries/design.ts, DraftChange) – die letzten 20 */
    themeDraftLog: jsonb().$type<Record<string, unknown>[]>().notNull().default([]),
    /** Vorschau-Link auf den Entwurf: SHA-256 des Tokens, gültig bis */
    previewTokenHash: text(),
    previewExpiresAt: timestamp({ withTimezone: true }),
    /** Versand ausbauen: Lieferschein (PDF) an die Versandmail hängen bzw. nach dem Versenden öffnen */
    deliveryNoteInMail: boolean().notNull().default(false),
    deliveryNoteAfterShip: boolean().notNull().default(false),
    /** Mail „Wieder da“ (C15): Formular an ausverkauften Artikeln; aus, bis der Händler es einschaltet */
    restockAlerts: boolean().notNull().default(false),
    /** Geöffneten Shop in Suchmaschinen aufnehmen; aus = noindex auf jeder Seite */
    searchIndexing: boolean().notNull().default(true),
    /** KI-Crawler (GPTBot, ClaudeBot, PerplexityBot, Google-Extended …) dürfen den Shop lesen */
    aiCrawlers: boolean().notNull().default(true),
    /** Bestätigungs-Tags: Codes von Google Search Console, Meta, Bing, Pinterest (seo-rules.ts) */
    siteVerification: jsonb().$type<SiteVerification>().notNull().default({}),
    /** SEO-Bereich: Titel und Meta-Beschreibung der Startseite; leer = Shopname bzw. Hero-Text */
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
    uniqueIndex().on(t.slug),
    uniqueIndex("shops_one_per_tenant").on(t.tenantId),
    check("shops_slug_format", sql`${t.slug} ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'`),
  ],
);

/** Eigene Domains der Händler (Phase D: Verifizierung per TXT, On-Demand-SSL). */
export const domains = pgTable(
  "domains",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    hostname: text().notNull(),
    verifyToken: text().notNull(),
    dnsStatus: dnsStatusEnum().notNull().default("pending"),
    sslStatus: sslStatusEnum().notNull().default("pending"),
    isPrimary: boolean().notNull().default(false),
    verifiedAt: timestamp({ withTimezone: true }),
    /** Ingress bei mittwald (angelegt, sobald unser TXT-Nachweis stimmt) */
    ingressId: text(),
    /** Letzte Prüfung und was dabei noch fehlte – für die Anzeige im Admin */
    checkedAt: timestamp({ withTimezone: true }),
    lastError: text(),
    createdAt: createdAt(),
  },
  (t) => [
    // Eindeutig über alle Tenants erst mit Nachweis: Ein bloßer Eintrag blockiert eine fremde
    // Domain nicht mehr – wer zuerst per DNS nachweist, bekommt sie (Sicherheitsprüfung 14.12.).
    uniqueIndex("domains_verified_hostname_key")
      .on(t.hostname)
      .where(sql`${t.verifiedAt} IS NOT NULL`),
    uniqueIndex("domains_tenant_hostname_key").on(t.tenantId, t.hostname),
    index().on(t.shopId),
    check("domains_hostname_lowercase", sql`${t.hostname} = lower(${t.hostname})`),
  ],
);

/**
 * API-Schlüssel pro Tenant. Gespeichert wird nur der SHA-256-Hash; `prefix` zeigt die ersten
 * Zeichen zum Wiedererkennen. Importer und MCP-Server nutzen später dieselbe API.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    prefix: text().notNull(),
    hash: text().notNull(),
    scopes: text().array().notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.hash), index().on(t.tenantId)],
);
