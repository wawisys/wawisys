import { foreignKey, index, pgTable, primaryKey, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.js";
import { products } from "./catalog.js";
import { customers } from "./customers.js";
import { shops, tenantId } from "./tenant.js";

/**
 * Merkliste im Shop (Sprint C13). Als Gast ist die ID das Geheimnis im Cookie (wie der Warenkorb,
 * zufällige UUID, httpOnly), mit Kundenkonto hängt die Liste am Kunden (eine je Shop) und ist auf
 * jedem Gerät da. Meldet sich ein Gast an, wandern seine Artikel in die Liste des Kontos. Gast-
 * Listen ohne Änderung seit 180 Tagen räumt `delete_stale_wishlists` weg.
 */
export const wishlists = pgTable(
  "wishlists",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: tenantId(),
    shopId: uuid()
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    /** Kundenkonto; null = Gast (nur über das Cookie erreichbar) */
    customerId: uuid().references(() => customers.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("wishlists_id_tenant").on(t.id, t.tenantId),
    unique("wishlists_customer").on(t.shopId, t.customerId),
    index().on(t.tenantId),
    index().on(t.updatedAt),
  ],
);

/** Gemerkte Artikel – je Liste ein Artikel höchstens einmal, die Variante wählt man beim Kauf */
export const wishlistItems = pgTable(
  "wishlist_items",
  {
    wishlistId: uuid().notNull(),
    tenantId: tenantId(),
    productId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.wishlistId, t.productId] }),
    foreignKey({
      columns: [t.wishlistId, t.tenantId],
      foreignColumns: [wishlists.id, wishlists.tenantId],
      name: "wishlist_items_list_same_tenant",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.productId, t.tenantId],
      foreignColumns: [products.id, products.tenantId],
      name: "wishlist_items_product_same_tenant",
    }).onDelete("cascade"),
    index().on(t.productId),
    index().on(t.tenantId),
  ],
);
