import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { BoxItem } from "../box-rules.js";
import { createdAt, updatedAt } from "./columns.js";
import { batchOffers, variants } from "./catalog.js";
import { sellingPlans } from "./subscription-contracts.js";
import { shops, tenantId } from "./tenant.js";

/**
 * Versandzonen (Sprint C2): Länder mit einer Pauschale und optionaler Gratis-ab-Schwelle.
 * Jedes Land gehört höchstens zu einer Zone (geprüft in der App).
 */
export const shippingZones = pgTable(
  "shipping_zones",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    name: text().notNull(),
    /** ISO-3166-Codes, z. B. {DE} oder {AT,CH} */
    countries: text().array().notNull(),
    /** Pauschale in Cent */
    price: integer().notNull(),
    /** Ab diesem Warenwert (Cent) versandkostenfrei; null = nie */
    freeFrom: integer(),
    /** Versand je Abo-Lieferung in Cent (Sprint S1); null = wie `price`/`freeFrom` */
    subscriptionPrice: integer(),
    /** Lieferzeit für Kunden (Pflichtangabe, Art. 246a § 1 EGBGB), z. B. „2–4 Werktage“ */
    deliveryTime: text().notNull().default("2–4 Werktage"),
    /** Versandart für Etiketten in diese Zone (P1), z. B. Sendcloud „dhl:paket“; null = beim Erstellen wählen */
    shippingOptionCode: text(),
    /** Name der Versandart zur Anzeige, z. B. „DHL Paket 0–5 kg“ */
    shippingOptionName: text(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.tenantId),
    check(
      "shipping_zones_price",
      sql`${t.price} >= 0 and (${t.freeFrom} is null or ${t.freeFrom} >= 0) and (${t.subscriptionPrice} is null or ${t.subscriptionPrice} >= 0)`,
    ),
  ],
);

/**
 * Warenkorb (Sprint C2). Die ID ist das Geheimnis im Cookie des Shops (zufällige UUID, httpOnly).
 * Alte Körbe räumt später ein Job weg (updated_at).
 */
export const carts = pgTable(
  "carts",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    country: text().notNull().default("DE"),
    /** Eingegebener Rabattcode (P2); ob er gilt, prüft jede Anzeige und die Bestellung neu */
    discountCode: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("carts_id_tenant").on(t.id, t.tenantId), index().on(t.updatedAt)],
);

/**
 * Positionen im Korb. Dieselbe Variante kann einmal als Einmalkauf und je Abo-Plan einmal im Abo
 * darin liegen (Sprint S2) – eindeutig über (Korb, Variante, Plan), auch wenn der Plan null ist.
 */
export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    cartId: uuid().notNull(),
    tenantId: tenantId(),
    variantId: uuid().notNull(),
    /** Abo-Plan; null = Einmalkauf. Wird der Plan gelöscht, fällt die Position aus dem Korb */
    sellingPlanId: uuid(),
    quantity: integer().notNull(),
    /** Box zum Selbstzusammenstellen (S7): gewählter Inhalt */
    selection: jsonb().$type<BoxItem[]>(),
    /** Angebot je Charge (KI Automat Sprint 2); null = normale Ware */
    batchOfferId: uuid(),
    /** Angebotspreis, den der Kunde zuletzt gesehen hat – weicht er ab, muss er neu bestätigen */
    seenPrice: integer(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("cart_items_line")
      .on(t.cartId, t.variantId, t.sellingPlanId, t.batchOfferId)
      .nullsNotDistinct(),
    foreignKey({
      columns: [t.cartId, t.tenantId],
      foreignColumns: [carts.id, carts.tenantId],
      name: "cart_items_cart_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.variantId, t.tenantId],
      foreignColumns: [variants.id, variants.tenantId],
      name: "cart_items_variant_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.batchOfferId, t.tenantId],
      foreignColumns: [batchOffers.id, batchOffers.tenantId],
      name: "cart_items_offer_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.sellingPlanId, t.tenantId],
      foreignColumns: [sellingPlans.id, sellingPlans.tenantId],
      name: "cart_items_plan_same_tenant",
    }).onDelete("cascade"),
    check("cart_items_quantity", sql`${t.quantity} > 0 and ${t.quantity} <= 999`),
  ],
);
