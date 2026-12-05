import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { shops, tenantId } from "./tenant.js";

/*
 * Veröffentlichte Shop-Designs (Phase G, ENTSCHEIDUNGEN.md Punkt 37): jede Veröffentlichung
 * wird hier abgelegt, damit „Zurück zu Version X“ geht. Behalten werden die letzten 10 je Shop
 * (queries/design.ts räumt beim Veröffentlichen auf).
 */
export const themeVersions = pgTable(
  "theme_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    theme: jsonb().$type<Record<string, unknown>>().notNull(),
    publishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    publishedBy: text().references(() => user.id, { onDelete: "set null" }),
    /** Der Entwurf dieser Version stammt (auch) von Claude */
    byClaude: boolean().notNull().default(false),
  },
  (t) => [index().on(t.shopId, t.publishedAt)],
);
