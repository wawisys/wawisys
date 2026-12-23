import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { variants } from "./catalog.js";
import { createdAt, updatedAt } from "./columns.js";
import { tenantId } from "./tenant.js";

/*
 * B2B-Preise (Sprint C12): Kundengruppen wie „Händler“ oder „Gastro“. Eine Gruppe hat einen
 * Rabatt in Prozent auf alle Einmalkäufe und bei Bedarf feste Preise je Variante (brutto in Cent,
 * wie alle Preise). `showNet`: Kunden der Gruppe sehen Nettopreise „zzgl. MwSt.“. Die Preise gelten
 * nur angemeldet (Kundenkonto, C11); Abos behalten ihre eigenen Preise.
 */

export const customerGroups = pgTable(
  "customer_groups",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    /** Rabatt in Prozent auf den Listenpreis (0–90), wenn es keinen festen Preis gibt */
    percent: integer().notNull().default(0),
    showNet: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("customer_groups_id_tenant").on(t.id, t.tenantId),
    unique("customer_groups_name").on(t.tenantId, t.name),
    check(
      "customer_groups_values",
      sql`${t.percent} between 0 and 90 and length(${t.name}) between 1 and 60`,
    ),
  ],
);

export const customerGroupPrices = pgTable(
  "customer_group_prices",
  {
    tenantId: tenantId(),
    groupId: uuid().notNull(),
    variantId: uuid().notNull(),
    /** Fester Stückpreis brutto in Cent für diese Gruppe */
    priceGross: integer().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.variantId] }),
    index().on(t.tenantId, t.variantId),
    foreignKey({
      name: "customer_group_prices_group_same_tenant",
      columns: [t.groupId, t.tenantId],
      foreignColumns: [customerGroups.id, customerGroups.tenantId],
    }).onDelete("cascade"),
    foreignKey({
      name: "customer_group_prices_variant_same_tenant",
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
    }).onDelete("cascade"),
    check("customer_group_prices_price", sql`${t.priceGross} between 0 and 100000000`),
  ],
);
