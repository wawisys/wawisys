import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  AutomationApp,
  AutomationMode,
  BannerFormat,
  BannerTemplate,
  CandidateVerdict,
  MhdWeeklyConfig,
  OfferTexts,
  RunResult,
  RunStatus,
  ShopCheckItem,
} from "../automation-rules.js";
import { user } from "./auth.js";
import { batchOffers, productSales, salePromotions, stockBatches, variants } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * KI Automat (Sprint 3): eine Zeile je Firma und Anwendung (erst „mhd_weekly“). Aus bis zum
 * Einschalten; `paused_at` = „Alles anhalten“ – der Worker tut dann nichts mehr.
 */
export const automations = pgTable(
  "automations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    app: text().$type<AutomationApp>().notNull(),
    enabled: boolean().notNull().default(false),
    mode: text().$type<AutomationMode>().notNull().default("approval"),
    config: jsonb().$type<Partial<MhdWeeklyConfig>>().notNull().default({}),
    pausedAt: timestamp({ withTimezone: true }),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("automations_id_tenant").on(t.id, t.tenantId),
    unique("automations_app").on(t.tenantId, t.app),
    check("automations_app_value", sql`${t.app} in ('mhd_weekly')`),
    check("automations_mode_value", sql`${t.mode} in ('preview', 'approval', 'auto')`),
  ],
);

/**
 * Ein Lauf je Automation, Kalenderwoche und Art (eindeutig, damit nichts doppelt startet): seit
 * Sprint M15 je Woche ein MHD-Angebot und ein Restposten
 */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    automationId: uuid().notNull(),
    /** ISO-Kalenderwoche, z. B. „2027-W02“ */
    periodKey: text().notNull(),
    status: text().$type<RunStatus>().notNull().default("planned"),
    /** Modus beim Vorbereiten */
    mode: text().$type<AutomationMode>().notNull(),
    /** Geprüfte Chargen mit Grund (die ersten 20) */
    candidates: jsonb().$type<CandidateVerdict[]>().notNull().default([]),
    batchId: uuid(),
    /**
     * „mhd“ = Charge mit MHD, „remnant“ = Restbestand eines Artikels (Preissenkung), „sale“ =
     * befristeter Rabatt auf einen Artikel (Sprint M19, danach wieder der alte Preis)
     */
    kind: text().$type<"mhd" | "remnant" | "sale">().notNull().default("mhd"),
    /** „auto“ = Wochenlauf des Automaten, „manual“ = selbst angelegtes Angebot (Sprint M18) */
    origin: text().$type<"auto" | "manual">().notNull().default("auto"),
    /** Restbestand: Variante für Banner und Prüfung (der Preis sinkt für alle Varianten) */
    variantId: uuid(),
    /** Auswahl: Rabatt heute, Angebotspreis, Normalpreis, MHD, letzter Verkaufstag */
    decision: jsonb().$type<{
      percent: number;
      offerPrice: number;
      listPrice: number;
      /** null bei Restbestand */
      bestBefore: string | null;
      lastSaleDay: string;
      quantity: number;
      productTitle: string;
      /** Restbestand: Preise vor der Senkung je Variante (zum Zurücknehmen) */
      previousPrices?: Record<string, number>;
      /**
       * Restposten (Sprint M15): „flag“ = Haken am Artikel, „auto“ = vom Automaten gefunden;
       * „manual“ = selbst angelegt (Sprint M18, auch bei MHD: fester Rabatt statt Stufen)
       */
      source?: "flag" | "auto" | "manual";
      /** Restposten: Grund, z. B. „seit 143 Tagen kein Verkauf“ */
      reason?: string;
      /** Termin von Hand (Sprint M16): letzter Angebotstag statt Wochenplan */
      endsOn?: string;
      /** Rabattaktion (Sprint M20): Zahl der Artikel und warum andere fehlen */
      articles?: number;
      skipped?: string;
      /** Termin von Hand gesetzt: Mail im selben Abstand zum Start, verfällt nicht am Wochenwechsel */
      scheduled?: boolean;
    }>(),
    /** Texte mit Platzhaltern, wie geprüft */
    texts: jsonb().$type<OfferTexts>(),
    /** „ai“ = von der KI, „standard“ = fester Text */
    textSource: text().$type<"ai" | "standard">(),
    /** Warum der Standardtext (KI aus, Ausfall, Prüfung); null = KI-Text */
    textNote: text(),
    aiMs: integer(),
    /** Live gehen ab (aus dem Zeitplan) */
    liveAt: timestamp({ withTimezone: true }),
    approvedBy: text().references(() => user.id, { onDelete: "set null" }),
    approvedAt: timestamp({ withTimezone: true }),
    batchOfferId: uuid(),
    /** Befristeter Rabatt (Sprint M19), angelegt beim Livegang */
    saleId: uuid(),
    /**
     * Rabattaktion auf viele Artikel (Sprint M20, Art „sale“). `variant_id` und `sale_id` gehören
     * dann zum Artikel, der für Bannerbild und Prüfung der Shopseite steht.
     */
    promotionId: uuid(),
    error: text(),
    /** Sprint 6: Prüfung der Shopseite nach dem Livegang – passed / failed, null = offen */
    checkStatus: text().$type<"passed" | "failed">(),
    checkResult: jsonb().$type<ShopCheckItem[]>(),
    checkAttempts: integer().notNull().default(0),
    checkedAt: timestamp({ withTimezone: true }),
    /** Angebotsmail ab (aus dem Zeitplan); Stand: started / skipped / manual, null = offen */
    mailAt: timestamp({ withTimezone: true }),
    mailStatus: text().$type<"started" | "skipped" | "manual">(),
    /** „Andere Charge“: diese Chargen kommen in diesem Lauf nicht mehr infrage */
    excludedBatchIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Ergebnis am Ende des Angebots */
    result: jsonb().$type<RunResult>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("automation_runs_id_tenant").on(t.id, t.tenantId),
    // Ein Wochenlauf je Art; selbst angelegte Angebote (M18) zählen nicht mit
    uniqueIndex("automation_runs_period")
      .on(t.automationId, t.periodKey, t.kind)
      .where(sql`${t.origin} = 'auto'`),
    check("automation_runs_origin_value", sql`${t.origin} in ('auto', 'manual')`),
    foreignKey({
      columns: [t.automationId, t.tenantId],
      foreignColumns: [automations.id, automations.tenantId],
      name: "automation_runs_automation_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.batchId, t.tenantId],
      foreignColumns: [stockBatches.id, stockBatches.tenantId],
      name: "automation_runs_batch_same_tenant",
    }).onDelete("set null"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "automation_runs_variant_same_tenant",
    }).onDelete("set null"),
    foreignKey({
      columns: [t.batchOfferId, t.tenantId],
      foreignColumns: [batchOffers.id, batchOffers.tenantId],
      name: "automation_runs_offer_same_tenant",
    }).onDelete("set null"),
    foreignKey({
      columns: [t.saleId, t.tenantId],
      foreignColumns: [productSales.id, productSales.tenantId],
      name: "automation_runs_sale_same_tenant",
    }).onDelete("set null"),
    foreignKey({
      columns: [t.promotionId, t.tenantId],
      foreignColumns: [salePromotions.id, salePromotions.tenantId],
      name: "automation_runs_promotion_same_tenant",
    }).onDelete("set null"),
    index().on(t.tenantId, t.createdAt),
    check("automation_runs_check_value", sql`${t.checkStatus} in ('passed', 'failed')`),
    check("automation_runs_kind_value", sql`${t.kind} in ('mhd', 'remnant', 'sale')`),
    check("automation_runs_mail_value", sql`${t.mailStatus} in ('started', 'skipped', 'manual')`),
    check(
      "automation_runs_status_value",
      sql`${t.status} in ('planned', 'prepared', 'awaiting_approval', 'approved', 'live', 'ended', 'skipped', 'failed', 'stopped')`,
    ),
  ],
);

/**
 * Protokoll des Automaten: Läufe, Freigaben, Änderungen an Modus und Grenzen, Anhalten. Nachweis –
 * die App darf anlegen und lesen, nicht ändern oder löschen.
 */
export const automationLog = pgTable(
  "automation_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    automationId: uuid().notNull(),
    runId: uuid(),
    userId: text().references(() => user.id, { onDelete: "set null" }),
    /** Kurzer deutscher Satz, z. B. „Modus auf Vollautomatisch geändert“ */
    message: text().notNull(),
    detail: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.automationId, t.tenantId],
      foreignColumns: [automations.id, automations.tenantId],
      name: "automation_log_automation_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.runId, t.tenantId],
      foreignColumns: [automationRuns.id, automationRuns.tenantId],
      name: "automation_log_run_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.createdAt),
    check("automation_log_message", sql`char_length(${t.message}) between 1 and 500`),
  ],
);

/** Gespeichertes Bild (wie in @wawisys/media): Basis-Pfad und Breiten */
export type CampaignImage = { basePath: string; widths: number[]; width: number; height: number };

/** Fertiges Banner (Sprint M16): Bild aus der Medienbibliothek mit Alternativtext */
export type CampaignBanner = CampaignImage & { alt: string };

/**
 * Kampagne eines Laufs (Sprint 4): das Angebotsbanner auf der Startseite. Sichtbar, solange der
 * Lauf live ist und sein Angebot läuft – keine eigene Zeitsteuerung, nichts am Theme. Die drei
 * Bildformate (WebP und JPG) für Mail und Social rendert der Worker, neu bei jeder Rabattstufe.
 */
export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    runId: uuid().notNull(),
    template: text().$type<BannerTemplate>().notNull().default("side"),
    /** Eigenes Bild statt des Produktfotos; null = erstes Produktbild */
    customImage: jsonb().$type<CampaignImage>(),
    /** Fertiges Banner aus den Medien (Sprint M16): ersetzt das erzeugte Banner, so wie es ist */
    ownBanner: jsonb().$type<CampaignBanner>(),
    /** Gerenderte Bilder je Format: Pfade im Speicher */
    images: jsonb().$type<Partial<Record<BannerFormat, { webp: string; jpg: string }>>>(),
    /** Stand der Bilder (bannerKey); weicht er ab, rendert der Worker neu */
    renderKey: text(),
    renderedAt: timestamp({ withTimezone: true }),
    renderError: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("campaigns_run").on(t.runId),
    foreignKey({
      columns: [t.runId, t.tenantId],
      foreignColumns: [automationRuns.id, automationRuns.tenantId],
      name: "campaigns_run_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.createdAt),
    check("campaigns_template_value", sql`${t.template} in ('side', 'background')`),
  ],
);
