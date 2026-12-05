import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { createdAt } from "./columns.js";
import { tenants } from "./tenant.js";

/*
 * Betreiber-Bereich (Sprint B, Len 04.11.). Sperren liegen in eigenen Tabellen, die die App nicht
 * selbst schreiben darf (Migration 0093: nur über SECURITY-DEFINER-Funktionen) – sonst könnte
 * sich eine Firma per Admin-Rolle selbst entsperren.
 */

/** Gesperrte Firma: Shop „vorübergehend nicht erreichbar“, Admin nur mit Hinweis */
export const tenantBlocks = pgTable("tenant_blocks", {
  tenantId: uuid()
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  blockedBy: text().references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** Gesperrte Person: abgemeldet, keine Anmeldung mehr */
export const userBlocks = pgTable("user_blocks", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  blockedBy: text().references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Was der Betreiber getan hat. Ohne Fremdschlüssel, damit der Eintrag das Löschen der Firma oder
 * Person überdauert; Namen stehen deshalb in `detail`.
 */
export const operatorLog = pgTable(
  "operator_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: text().notNull(),
    action: text().notNull(),
    tenantId: uuid(),
    userId: text(),
    reason: text(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.createdAt)],
);
