import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { categories, variants } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Regeln für Preisvorschläge (KI Automat Sprint 8, Len 28.12.: „Standard + je Kategorie“). Eine
 * Zeile ohne Kategorie ist der Standard, Zeilen mit Kategorie weichen davon ab. Ohne Zeile gelten
 * die Werte aus `DEFAULT_PRICE_RULE` (price-rules.ts). RLS in Migration 0132.
 */
export const priceRules = pgTable(
  "price_rules",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    /** null = Standard */
    categoryId: uuid(),
    /** Mindestmarge in Prozent vom Nettopreis */
    minMarginPercent: integer().notNull(),
    /** Änderung je Schritt in Prozent (höchstens 10) */
    stepPercent: integer().notNull(),
    /** Mindestabstand zwischen zwei Preisänderungen in Tagen */
    minGapDays: integer().notNull(),
    /** Senken, wenn der Bestand länger reicht als so viele Tage */
    lowerCoverageDays: integer().notNull(),
    /** Senken, wenn so viele Tage nichts verkauft wurde (und Bestand da ist) */
    idleDays: integer().notNull(),
    /** Erhöhen, wenn der Bestand kürzer reicht als Lieferzeit + so viele Tage … */
    raiseBufferDays: integer().notNull(),
    /** … und mindestens so viele Verkäufe in 90 Tagen da sind */
    raiseMinSales: integer().notNull(),
    updatedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("price_rules_category").on(t.tenantId, t.categoryId).nullsNotDistinct(),
    foreignKey({
      columns: [t.categoryId, t.tenantId],
      foreignColumns: [categories.id, categories.tenantId],
      name: "price_rules_category_same_tenant",
    }).onDelete("cascade"),
    check(
      "price_rules_values",
      sql`${t.minMarginPercent} between 0 and 90 and ${t.stepPercent} between 1 and 10
        and ${t.minGapDays} between 1 and 365 and ${t.lowerCoverageDays} between 14 and 730
        and ${t.idleDays} between 14 and 365 and ${t.raiseBufferDays} between 0 and 90
        and ${t.raiseMinSales} between 1 and 10000`,
    ),
  ],
);

/**
 * Übernommene Preisvorschläge (Sprint 8): alter und neuer Preis, die Rechnung zum Zeitpunkt der
 * Freigabe und wer freigegeben hat. „Rückgängig“ setzt den alten Preis zurück und `undone_at`.
 */
export const priceChanges = pgTable(
  "price_changes",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    oldPrice: integer().notNull(),
    newPrice: integer().notNull(),
    direction: text().$type<"lower" | "raise">().notNull(),
    steps: jsonb().$type<string[]>().notNull().default([]),
    approvedBy: text().references(() => user.id, { onDelete: "set null" }),
    approvedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    undoneAt: timestamp({ withTimezone: true }),
    undoneBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "price_changes_variant_same_tenant",
    }).onDelete("cascade"),
    index().on(t.tenantId, t.approvedAt),
    index().on(t.variantId),
    check(
      "price_changes_values",
      sql`${t.oldPrice} >= 0 and ${t.newPrice} >= 0 and ${t.direction} in ('lower', 'raise')`,
    ),
  ],
);
