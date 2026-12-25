"use server";

import { cookies, headers } from "next/headers";
import { z } from "zod";
import {
  createCart,
  getCart,
  reorderToCart,
  setWishlistItem,
  withTenant,
  WishlistError,
  type ReorderSkip,
} from "@wawisys/db";
import { CART_COOKIE_OPTIONS, cartCookieName } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";
import { shopMember } from "@/lib/portal";
import { WISHLIST_COOKIE_OPTIONS, wishlistCookieName, wishlistOwner } from "@/lib/wishlist";

/*
 * Merkliste und „Erneut bestellen“ (Sprint C13). Der Shop kommt aus dem Proxy-Header, nicht aus
 * Eingaben des Browsers.
 */

async function shopFront() {
  const key = (await headers()).get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front) throw new Error("Shop nicht gefunden");
  return front;
}

export type WishlistResult = { ok: true } | { ok: false; error: string };

/** Artikel merken (`saved`) oder von der Merkliste nehmen */
export async function setWishlistAction(
  productId: string,
  saved: boolean,
): Promise<WishlistResult> {
  const parsed = z.object({ productId: z.uuid(), saved: z.boolean() }).safeParse({
    productId,
    saved,
  });
  if (!parsed.success) return { ok: false, error: "Ungültige Auswahl." };
  const front = await shopFront();
  const owner = await wishlistOwner(front, parsed.data.saved);
  try {
    const id = await withTenant(db, front.shop.tenantId, (tx) =>
      setWishlistItem(
        tx,
        front.shop.tenantId,
        front.shop.shopId,
        owner,
        parsed.data.productId,
        parsed.data.saved,
      ),
    );
    // Gast: neue Liste ins Cookie (auch wenn die alte inzwischen ins Konto gewandert ist)
    if (!owner.customerId && id && id !== owner.guestId) {
      (await cookies()).set(wishlistCookieName(front.shop.shopId), id, WISHLIST_COOKIE_OPTIONS);
    }
    return { ok: true };
  } catch (error) {
    if (!(error instanceof WishlistError)) throw error;
    return {
      ok: false,
      error:
        error.code === "full"
          ? "Deine Merkliste ist voll. Entferne zuerst etwas."
          : "Dieser Artikel ist nicht mehr erhältlich.",
    };
  }
}

const SKIP_TEXT: Record<ReorderSkip, string> = {
  gone: "nicht mehr erhältlich",
  sold_out: "ausverkauft",
  subscription: "läuft im Abo weiter",
  subscription_only: "gibt es nur im Abo",
  members_only: "nur für Mitglieder",
  unavailable: "nicht mehr erhältlich",
};

export type ReorderState = {
  /** Ergebnis in einem Satz */
  message: string;
  /** Hinweise je Position, die nicht (ganz) in den Korb kam */
  notes: string[];
  /** Mindestens eine Position im Korb – dann öffnet die Seite den Warenkorb */
  added: boolean;
} | null;

/** Positionen einer Bestellung (per Status-Link) zu heutigen Preisen in den Warenkorb */
export async function reorderAction(token: string): Promise<ReorderState> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    return { message: "Diese Bestellung gibt es nicht.", notes: [], added: false };
  }
  const front = await shopFront();
  const { tenantId, shopId } = front.shop;
  const jar = await cookies();
  const name = cartCookieName(shopId);
  const cartId = jar.get(name)?.value ?? null;
  const member = Boolean(await shopMember(front));
  const outcome = await withTenant(db, tenantId, async (tx) => {
    let id =
      cartId && /^[0-9a-f-]{36}$/.test(cartId) && (await getCart(tx, cartId, shopId))
        ? cartId
        : null;
    id ??= await createCart(tx, tenantId, shopId);
    return { id, result: await reorderToCart(tx, tenantId, shopId, id, token, member) };
  });
  if (!outcome.result) {
    return { message: "Diese Bestellung gibt es nicht.", notes: [], added: false };
  }
  if (outcome.id !== cartId) jar.set(name, outcome.id, CART_COOKIE_OPTIONS);
  const { added, skipped, reduced } = outcome.result;
  const notes = [
    ...reduced.map((title) => `${title}: weniger Stück als damals, mehr ist nicht auf Lager`),
    ...skipped.map((s) => `${s.title}: ${SKIP_TEXT[s.reason]}`),
  ];
  const message =
    added === 0
      ? "Aus dieser Bestellung ist gerade nichts mehr erhältlich."
      : added === 1
        ? "1 Artikel liegt im Warenkorb – zum heutigen Preis."
        : `${added} Artikel liegen im Warenkorb – zu heutigen Preisen.`;
  return { message, notes, added: added > 0 };
}
