import { cache } from "react";
import { cookies } from "next/headers";
import {
  accountCustomerId,
  GUEST_WISHLIST_DAYS,
  mergeGuestWishlist,
  wishlistProductIds,
  withTenant,
  type WishlistOwner,
} from "@wawisys/db";
import { CART_COOKIE_OPTIONS } from "./cart";
import { db } from "./db";
import type { Front } from "./front";
import { accountSession } from "./portal";

/*
 * Merkliste im Shop (Sprint C13). Gäste: zufällige Listen-ID im httpOnly-Cookie – sie speichert
 * nur, was der Besucher selbst merkt, daher ohne Einwilligung zulässig (§ 25 Abs. 2 Nr. 2 TDDDG).
 * Angemeldet: Liste am Kunden, auf jedem Gerät; eine Gast-Liste wandert dabei ins Konto.
 */

export const wishlistCookieName = (shopId: string) => `wws_merk_${shopId.slice(0, 8)}`;

export const WISHLIST_COOKIE_OPTIONS = {
  ...CART_COOKIE_OPTIONS,
  maxAge: GUEST_WISHLIST_DAYS * 24 * 60 * 60,
};

/**
 * Wem gehört die Merkliste? `create` legt zum angemeldeten Konto den Kunden an (nur beim Merken).
 * Ist jemand angemeldet und liegt noch eine Gast-Liste im Cookie, wird sie ins Konto übernommen –
 * das Cookie zeigt danach ins Leere und wird beim nächsten Merken als Gast ersetzt.
 */
export async function wishlistOwner(front: Front, create = false): Promise<WishlistOwner> {
  const guestId = (await cookies()).get(wishlistCookieName(front.shop.shopId))?.value ?? null;
  const session = await accountSession(front);
  if (!session) return { customerId: null, guestId };
  const { tenantId, shopId } = front.shop;
  const customerId = await withTenant(db, tenantId, async (tx) => {
    const id = await accountCustomerId(tx, tenantId, session.email, create || Boolean(guestId));
    if (id && guestId) await mergeGuestWishlist(tx, shopId, guestId, id);
    return id;
  });
  return { customerId, guestId: null };
}

/** Gemerkte Artikel des Besuchers – einmal je Anfrage (Layout, Kacheln, Seite) */
export const savedProductIds = cache(async (front: Front): Promise<string[]> => {
  const owner = await wishlistOwner(front);
  if (!owner.customerId && !owner.guestId) return [];
  return withTenant(db, front.shop.tenantId, (tx) =>
    wishlistProductIds(tx, front.shop.shopId, owner),
  );
});
