import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { orderItems, orders, products, wishlistItems, wishlists } from "../schema/index.js";
import { addToCart, CartError } from "./cart.js";

/*
 * Merkliste und „Erneut bestellen“ im Shop (Sprint C13). Wer die Liste hält, sagt `WishlistOwner`:
 * mit Kundenkonto der Kunde (geräteübergreifend), sonst die Gast-Liste aus dem Cookie. Alle
 * Funktionen erwarten withTenant; der Shop kommt aus dem Proxy, nie aus dem Browser.
 */

/** Höchstens so viele Artikel je Liste – schützt vor Missbrauch, reicht jedem Kunden */
export const MAX_WISHLIST_ITEMS = 200;

/** Gast-Listen ohne Änderung so lange behalten (Cookie lebt genauso lange) */
export const GUEST_WISHLIST_DAYS = 180;

export class WishlistError extends Error {
  constructor(public readonly code: "full" | "not_found") {
    super(code);
  }
}

export interface WishlistOwner {
  /** Kunde des angemeldeten Kontos; null = Gast */
  customerId: string | null;
  /** ID aus dem Gast-Cookie; null = noch keine Liste */
  guestId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Liste des Besuchers in diesem Shop oder null. Eine fremde oder vergebene Gast-ID gilt nicht. */
export async function findWishlist(
  tx: Tx,
  shopId: string,
  owner: WishlistOwner,
): Promise<string | null> {
  if (owner.customerId) {
    const [row] = await tx
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(and(eq(wishlists.shopId, shopId), eq(wishlists.customerId, owner.customerId)));
    return row?.id ?? null;
  }
  if (!owner.guestId || !UUID.test(owner.guestId)) return null;
  const [row] = await tx
    .select({ id: wishlists.id })
    .from(wishlists)
    .where(
      and(
        eq(wishlists.id, owner.guestId),
        eq(wishlists.shopId, shopId),
        isNull(wishlists.customerId),
      ),
    );
  return row?.id ?? null;
}

async function ensureWishlist(
  tx: Tx,
  tenantId: string,
  shopId: string,
  owner: WishlistOwner,
): Promise<string> {
  const found = await findWishlist(tx, shopId, owner);
  if (found) return found;
  if (owner.customerId) {
    await tx
      .insert(wishlists)
      .values({ tenantId, shopId, customerId: owner.customerId })
      .onConflictDoNothing();
    const again = await findWishlist(tx, shopId, owner);
    if (again) return again;
  }
  const [created] = await tx
    .insert(wishlists)
    .values({ tenantId, shopId, customerId: owner.customerId })
    .returning({ id: wishlists.id });
  return created!.id;
}

/** IDs der gemerkten Artikel (für die Herzen auf Kacheln und Produktseite) */
export async function wishlistProductIds(
  tx: Tx,
  shopId: string,
  owner: WishlistOwner,
): Promise<string[]> {
  const id = await findWishlist(tx, shopId, owner);
  if (!id) return [];
  const rows = await tx
    .select({ productId: wishlistItems.productId })
    .from(wishlistItems)
    .where(eq(wishlistItems.wishlistId, id))
    .orderBy(desc(wishlistItems.createdAt));
  return rows.map((r) => r.productId);
}

/**
 * Artikel merken (`saved`) oder vergessen. Legt die Liste bei Bedarf an und gibt ihre ID zurück –
 * die Storefront setzt sie bei Gästen ins Cookie. Wirft WishlistError bei unbekanntem oder
 * inaktivem Artikel und bei voller Liste.
 */
export async function setWishlistItem(
  tx: Tx,
  tenantId: string,
  shopId: string,
  owner: WishlistOwner,
  productId: string,
  saved: boolean,
): Promise<string | null> {
  if (!saved) {
    const id = await findWishlist(tx, shopId, owner);
    if (!id) return null;
    await tx
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.wishlistId, id), eq(wishlistItems.productId, productId)));
    await touch(tx, id);
    return id;
  }
  const [product] = await tx
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.active, true)));
  if (!product) throw new WishlistError("not_found");
  const id = await ensureWishlist(tx, tenantId, shopId, owner);
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(wishlistItems)
    .where(eq(wishlistItems.wishlistId, id));
  if ((count?.n ?? 0) >= MAX_WISHLIST_ITEMS) throw new WishlistError("full");
  await tx
    .insert(wishlistItems)
    .values({ wishlistId: id, tenantId, productId })
    .onConflictDoNothing();
  await touch(tx, id);
  return id;
}

async function touch(tx: Tx, id: string): Promise<void> {
  await tx
    .update(wishlists)
    .set({ updatedAt: sql`now()` })
    .where(eq(wishlists.id, id));
}

/**
 * Nach der Anmeldung: Artikel der Gast-Liste in die Liste des Kontos übernehmen (ohne Dubletten,
 * bis zur Höchstzahl) und die Gast-Liste löschen. Hat das Konto noch keine Liste, wird die
 * Gast-Liste zu seiner. Gibt zurück, ob es etwas zu übernehmen gab.
 */
export async function mergeGuestWishlist(
  tx: Tx,
  shopId: string,
  guestId: string,
  customerId: string,
): Promise<boolean> {
  const guest = await findWishlist(tx, shopId, { customerId: null, guestId });
  if (!guest) return false;
  const own = await findWishlist(tx, shopId, { customerId, guestId: null });
  if (!own) {
    await tx
      .update(wishlists)
      .set({ customerId, updatedAt: sql`now()` })
      .where(eq(wishlists.id, guest));
    return true;
  }
  await tx.execute(sql`
    insert into ${wishlistItems} (wishlist_id, tenant_id, product_id, created_at)
    select ${own}, g.tenant_id, g.product_id, g.created_at
    from ${wishlistItems} g
    where g.wishlist_id = ${guest}
    order by g.created_at desc
    limit greatest(${MAX_WISHLIST_ITEMS} - (select count(*) from ${wishlistItems} o where o.wishlist_id = ${own}), 0)
    on conflict do nothing`);
  await tx.delete(wishlists).where(eq(wishlists.id, guest));
  await touch(tx, own);
  return true;
}

/** Wie oft ist jeder Artikel gemerkt (Gäste und Konten)? Für den Admin, nur Anzahlen. */
export async function wishlistCounts(tx: Tx, productIds?: string[]): Promise<Map<string, number>> {
  if (productIds && productIds.length === 0) return new Map();
  const rows = await tx
    .select({ productId: wishlistItems.productId, n: sql<number>`count(*)::int` })
    .from(wishlistItems)
    .where(productIds ? inArray(wishlistItems.productId, productIds) : undefined)
    .groupBy(wishlistItems.productId);
  return new Map(rows.map((r) => [r.productId, r.n]));
}

/** Aufräumen über alle Firmen (Worker): Gast-Listen ohne Änderung seit `days` Tagen */
export async function deleteStaleWishlists(
  db: Executor,
  days = GUEST_WISHLIST_DAYS,
): Promise<number> {
  const result = await db.execute<{ delete_stale_wishlists: number }>(
    sql`select delete_stale_wishlists(${days})`,
  );
  return Number(result[0]?.delete_stale_wishlists ?? 0);
}

export type ReorderSkip =
  "gone" | "sold_out" | "subscription" | "subscription_only" | "members_only" | "unavailable";

export interface ReorderResult {
  /** Positionen, die im Korb gelandet sind */
  added: number;
  /** Positionen, die nicht (ganz) in den Korb konnten */
  skipped: { title: string; reason: ReorderSkip }[];
  /** Positionen mit weniger Stück als damals (Bestand) */
  reduced: string[];
}

const SKIP_BY_CART_ERROR: Record<CartError["code"], ReorderSkip> = {
  sold_out: "sold_out",
  not_found: "gone",
  subscription_only: "subscription_only",
  plan_unavailable: "unavailable",
  members_only: "members_only",
  offer_ended: "gone",
};

/**
 * „Erneut bestellen“: die Positionen einer Bestellung dieses Shops zu heutigen Preisen in den Korb
 * legen. Abo-Positionen und Geschenke bleiben draußen (das Abo läuft weiter), ebenso gelöschte,
 * inaktive oder ausverkaufte Varianten. Gibt null zurück, wenn es die Bestellung hier nicht gibt.
 */
export async function reorderToCart(
  tx: Tx,
  tenantId: string,
  shopId: string,
  cartId: string,
  statusToken: string,
  member = false,
): Promise<ReorderResult | null> {
  const [order] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.statusToken, statusToken), eq(orders.shopId, shopId)));
  if (!order) return null;
  const items = await tx
    .select({
      variantId: orderItems.variantId,
      title: orderItems.title,
      label: orderItems.label,
      quantity: orderItems.quantity,
      sellingPlanId: orderItems.sellingPlanId,
      subscriptionTerms: orderItems.subscriptionTerms,
      gift: orderItems.gift,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .orderBy(orderItems.title);
  const result: ReorderResult = { added: 0, skipped: [], reduced: [] };
  // Dieselbe Variante kann mehrfach vorkommen (z. B. einmal mit Rabatt) – zusammenfassen
  const wanted = new Map<string, { title: string; quantity: number }>();
  for (const item of items) {
    if (item.gift) continue;
    const title = item.label ? `${item.title} (${item.label})` : item.title;
    if (item.sellingPlanId || item.subscriptionTerms) {
      result.skipped.push({ title, reason: "subscription" });
      continue;
    }
    if (!item.variantId) {
      result.skipped.push({ title, reason: "gone" });
      continue;
    }
    const entry = wanted.get(item.variantId);
    if (entry) entry.quantity += item.quantity;
    else wanted.set(item.variantId, { title, quantity: item.quantity });
  }
  for (const [variantId, { title, quantity }] of wanted) {
    try {
      // Eigener Sicherungspunkt: ein Fehler in einer Zeile bricht den Rest nicht ab
      const added = await tx.transaction((sp) =>
        addToCart(sp, tenantId, cartId, variantId, quantity, null, null, member),
      );
      result.added += 1;
      if (added.clamped) result.reduced.push(title);
    } catch (error) {
      if (!(error instanceof CartError)) throw error;
      result.skipped.push({ title, reason: SKIP_BY_CART_ERROR[error.code] });
    }
  }
  return result;
}
