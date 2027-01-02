import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { customAppInstallations } from "./custom-apps.js";
import { createdAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/**
 * Hintergrund-Jobs (Sprint B4) – eine kleine Warteschlange in Postgres statt Redis oder pg-boss
 * (ENTSCHEIDUNGEN.md, Punkt 9). Ein Worker in der Admin-App holt Jobs über claim_job()
 * (Migration 0011, SKIP LOCKED) und arbeitet sie im Tenant-Kontext ab.
 *
 * draft   = angelegt, wartet auf Eingaben (z. B. Spalten-Zuordnung beim Import)
 * queued  = bereit; running = in Arbeit; done/failed = fertig
 */
export const jobStatusEnum = pgEnum("job_status", ["draft", "queued", "running", "done", "failed"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    type: text().notNull(),
    status: jobStatusEnum().notNull().default("draft"),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Fortschritt für die Anzeige, z. B. { done: 120, total: 500 } */
    progress: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb().$type<Record<string, unknown>>(),
    error: text(),
    attempts: integer().notNull().default(0),
    /** Frühester Start (Wiederholungen mit Abstand, z. B. Webhooks) */
    runAfter: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp({ withTimezone: true }),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.status, t.createdAt), index().on(t.tenantId, t.createdAt)],
);

/**
 * Webhook-Ziele (Sprint B6). Das Geheimnis für die HMAC-Signatur liegt verschlüsselt
 * (AES-256-GCM mit einem aus AUTH_SECRET abgeleiteten Schlüssel, apps/admin/src/lib/secret-box.ts).
 */
export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    url: text().notNull(),
    events: text().array().notNull(),
    secretEncrypted: text().notNull(),
    active: boolean().notNull().default(true),
    lastStatus: text(),
    lastAttemptAt: timestamp({ withTimezone: true }),
    /** Ziel einer eigenen App (F1); null = vom Händler unter Webhooks angelegt */
    customAppInstallationId: uuid().references(() => customAppInstallations.id, {
      onDelete: "cascade",
    }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.tenantId), index().on(t.customAppInstallationId)],
);
