import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Umzug aus anderen Shopsystemen (Sprint E1). Eine Quelle je Anbieter; der Zugang liegt
 * verschlüsselt (secret-box mit AUTH_SECRET, nur die Admin-App liest ihn).
 */
export interface ImportSettings {
  /** Steuersatz, wenn der Produkttyp keinen eigenen hat */
  defaultTaxRate: number;
  /** Produkttyp → Steuersatz, z. B. { "Bücher": 7 } */
  taxByType: Record<string, number>;
  importCustomers: boolean;
}

export const importSources = pgTable(
  "import_sources",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    provider: text().notNull(),
    /** z. B. „nordfaden.myshopify.com“ */
    shopDomain: text().notNull(),
    secretEncrypted: text().notNull(),
    shopName: text(),
    settings: jsonb()
      .$type<ImportSettings>()
      .notNull()
      .default(sql`'{"defaultTaxRate":19,"taxByType":{},"importCustomers":true}'::jsonb`),
    /** Letzter Probelauf oder Import: Zahlen, Warnungen, Fehler */
    lastReport: jsonb().$type<Record<string, unknown>>(),
    lastRunAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.tenantId, t.provider)],
);

/** Welche fremde ID zu welchem wawisys-Datensatz gehört – damit ein Abgleich nichts doppelt anlegt */
export const importRefs = pgTable(
  "import_refs",
  {
    tenantId: tenantId(),
    provider: text().notNull(),
    /** product, image, customer, collection */
    kind: text().notNull(),
    externalId: text().notNull(),
    internalId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex().on(t.tenantId, t.provider, t.kind, t.externalId),
    index().on(t.tenantId, t.internalId),
  ],
);

/** Dauerhafte Weiterleitungen alter Shop-Adressen (z. B. /products/salz → /produkt/salz) */
export const redirects = pgTable(
  "redirects",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    fromPath: text().notNull(),
    toPath: text().notNull(),
    /** Woher die Regel kommt, z. B. „shopify“ */
    source: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.tenantId, t.fromPath)],
);

/**
 * Stand des Umzugs-Assistenten (Phase U, U4) – eine Zeile je Firma. Gespeichert wird nur, was
 * sich nicht aus Verbindung, Berichten, Design-Verlauf und Domains ablesen lässt. RLS in
 * Migration 0075.
 */
export const migrationPlans = pgTable(
  "migration_plans",
  {
    tenantId: tenantId().primaryKey(),
    /** Gewähltes System (Schlüssel aus PROVIDERS im Admin) */
    provider: text(),
    /** own = bisheriges Design übernehmen, template = wawisys-Vorlage */
    designChoice: text().$type<"own" | "template">(),
    /** Seiten und Blog nicht übernehmen */
    contentSkipped: boolean().notNull().default(false),
    /** Händler hat den Shop in der Vorschau geprüft */
    previewConfirmedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "migration_plans_design_choice",
      sql`${t.designChoice} is null or ${t.designChoice} in ('own', 'template')`,
    ),
  ],
);
