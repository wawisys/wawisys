import { sql } from "drizzle-orm";
import { check, date, integer, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import type { ShopFooter, Topbar } from "../frame-rules.js";
import { updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/** Rahmen des Shops (Q8): Top-Leiste und Fußzeile; ohne Zeile gilt DEFAULT_FRAME */
export const shopFrames = pgTable("shop_frames", {
  tenantId: tenantId().primaryKey(),
  topbar: jsonb().$type<Partial<Topbar>>().notNull().default({}),
  footer: jsonb().$type<Partial<ShopFooter>>().notNull().default({}),
  updatedAt: updatedAt(),
});

/**
 * Was im Shop gesucht und angeklickt wird (Q8), nur als Summe je Tag – ohne Besucher, IP oder
 * Uhrzeit. search: key = vereinheitlichter Suchtext, label = wie getippt; product: key = Artikel-ID.
 */
export const shopPopular = pgTable(
  "shop_popular",
  {
    tenantId: tenantId(),
    kind: text().$type<"search" | "product">().notNull(),
    key: text().notNull(),
    day: date().notNull(),
    label: text().notNull().default(""),
    hits: integer().notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.kind, t.key, t.day] }),
    check("shop_popular_kind", sql`${t.kind} in ('search', 'product')`),
  ],
);
