import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { tenantId } from "./tenant.js";

/*
 * App „Cookie-Banner“ für die Shops der Händler (@wawisys/consent, Len 27.10.2026). Einstellungen
 * je Firma als JSON (geprüft mit dem Zod-Schema aus @wawisys/consent) und das Protokoll der
 * Einwilligungen als Nachweis (Art. 7 Abs. 1 DSGVO): zufällige Kennung, Auswahl, gekürzte IP,
 * Hash des User-Agents – kein Bezug zu Kundenkonten. Beide mit RLS.
 */
export const consentSettings = pgTable("consent_settings", {
  tenantId: tenantId().primaryKey(),
  config: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedBy: text(),
});

export const consentLog = pgTable(
  "consent_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    consentId: varchar({ length: 40 }).notNull(),
    version: integer().notNull(),
    /** accept | reject | custom */
    method: varchar({ length: 16 }).notNull(),
    categories: jsonb().$type<Record<string, boolean>>().notNull(),
    ipAnon: varchar({ length: 64 }).notNull().default(""),
    uaHash: varchar({ length: 64 }).notNull().default(""),
    path: varchar({ length: 255 }).notNull().default(""),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.tenantId, t.createdAt), index().on(t.tenantId, t.consentId)],
);
