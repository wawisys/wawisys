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
import { products, variants } from "./catalog.js";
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

/*
 * Staffelpreise (Sprint C14): „ab `minQuantity` Stück `percent` % Rabatt“ auf den Listenpreis,
 * je Artikel (alle Varianten zusammen gezählt). `groupId` null = für alle Kunden, auch Gäste;
 * sonst nur für die Gruppe – hat sie eigene Stufen, gelten für sie nur diese.
 */
export const productPriceTiers = pgTable(
  "product_price_tiers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    groupId: uuid(),
    minQuantity: integer().notNull(),
    percent: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("product_price_tiers_step").on(t.productId, t.groupId, t.minQuantity).nullsNotDistinct(),
    index().on(t.tenantId),
    index().on(t.groupId),
    foreignKey({
      name: "product_price_tiers_product_same_tenant",
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
    }).onDelete("cascade"),
    foreignKey({
      name: "product_price_tiers_group_same_tenant",
      columns: [t.groupId, t.tenantId],
      foreignColumns: [customerGroups.id, customerGroups.tenantId],
    }).onDelete("cascade"),
    check(
      "product_price_tiers_values",
      sql`${t.minQuantity} between 2 and 9999 and ${t.percent} between 1 and 90`,
    ),
  ],
);

/*
 * Feste Staffelpreise (Sprint C16): „ab `minQuantity` Stück `priceGross` je Stück“ für eine
 * Variante. Gezählt wird wie bei den Prozentstufen über alle Varianten des Artikels; `groupId`
 * null = für alle Kunden. Hat eine Gruppe für den Artikel eigene Stufen (gleich welcher Art),
 * gelten für sie nur diese.
 */
export const variantPriceTiers = pgTable(
  "variant_price_tiers",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    groupId: uuid(),
    minQuantity: integer().notNull(),
    /** Brutto in Cent */
    priceGross: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("variant_price_tiers_step").on(t.variantId, t.groupId, t.minQuantity).nullsNotDistinct(),
    index().on(t.tenantId),
    index().on(t.groupId),
    foreignKey({
      name: "variant_price_tiers_variant_same_tenant",
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
    }).onDelete("cascade"),
    foreignKey({
      name: "variant_price_tiers_group_same_tenant",
      columns: [t.groupId, t.tenantId],
      foreignColumns: [customerGroups.id, customerGroups.tenantId],
    }).onDelete("cascade"),
    check(
      "variant_price_tiers_values",
      sql`${t.minQuantity} between 2 and 9999 and ${t.priceGross} between 0 and 100000000`,
    ),
  ],
);
