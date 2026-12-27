"use server";

import { cookies, headers } from "next/headers";
import { z } from "zod";
import {
  addOfferToCart,
  addToCart,
  BoxError,
  CartError,
  confirmOfferPrice,
  createCart,
  getCart,
  offerToRegular,
  setCartCountry,
  setCartDiscountCode,
  setCartPlan,
  setCartQuantity,
  withTenant,
} from "@wawisys/db";
import { CART_COOKIE_OPTIONS, cartCookieName } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront } from "@/lib/front";
import { shopMember } from "@/lib/portal";

/* Warenkorb-Aktionen. Der Shop kommt aus dem Proxy-Header, nicht aus Eingaben des Browsers. */

async function context() {
  const key = (await headers()).get("x-shop-key");
  const front = key ? await getFront(key) : null;
  if (!front) throw new Error("Shop nicht gefunden");
  const jar = await cookies();
  const name = cartCookieName(front.shop.shopId);
  return { front, jar, name, cartId: jar.get(name)?.value ?? null };
}

export type AddResult = { ok: true; clamped: boolean } | { ok: false; error: string };

const CART_ERRORS: Record<CartError["code"], string> = {
  sold_out: "Diese Variante ist ausverkauft.",
  not_found: "Dieser Artikel ist nicht mehr erhältlich.",
  subscription_only: "Diesen Artikel gibt es nur im Abo.",
  plan_unavailable: "Dieses Abo gibt es für den Artikel nicht.",
  members_only: "Diesen Artikel gibt es nur für Mitglieder. Bitte melde dich unter „Mein Abo“ an.",
  offer_ended: "Dieses Angebot ist leider vorbei.",
};

async function cartFor(
  tx: Parameters<Parameters<typeof withTenant>[2]>[0],
  tenantId: string,
  shopId: string,
  cartId: string | null,
) {
  // Vorhandenen Korb nutzen, sonst (auch bei ungültigem Cookie) einen neuen anlegen
  const id =
    cartId && /^[0-9a-f-]{36}$/.test(cartId) && (await getCart(tx, cartId, shopId)) ? cartId : null;
  return id ?? (await createCart(tx, tenantId, shopId));
}

/** Angebot je Charge in den Korb (KI Automat Sprint 2) – eigene Position zum Angebotspreis */
export async function addOfferToCartAction(offerId: string, quantity = 1): Promise<AddResult> {
  const parsed = z
    .object({ offerId: z.uuid(), quantity: z.number().int().min(1).max(99) })
    .safeParse({ offerId, quantity });
  if (!parsed.success) return { ok: false, error: "Ungültige Auswahl." };
  const { front, jar, name, cartId } = await context();
  const { tenantId, shopId } = front.shop;
  const member = Boolean(await shopMember(front));
  try {
    const result = await withTenant(db, tenantId, async (tx) => {
      const id = await cartFor(tx, tenantId, shopId, cartId);
      const added = await addOfferToCart(
        tx,
        tenantId,
        id,
        parsed.data.offerId,
        parsed.data.quantity,
        member,
      );
      return { id, ...added };
    });
    if (result.id !== cartId) jar.set(name, result.id, CART_COOKIE_OPTIONS);
    return { ok: true, clamped: result.clamped };
  } catch (error) {
    if (error instanceof CartError) return { ok: false, error: CART_ERRORS[error.code] };
    throw error;
  }
}

/**
 * Angebotsposition im Korb: „confirm“ = neuen Angebotspreis bestätigen (der Preis kommt aus dem
 * Korb, nicht aus dem Browser), „regular“ = Angebot vorbei, zum normalen Preis nehmen
 */
export async function offerLineAction(
  offerId: string,
  action: "confirm" | "regular",
): Promise<void> {
  const parsed = z
    .object({ offerId: z.uuid(), action: z.enum(["confirm", "regular"]) })
    .safeParse({ offerId, action });
  const { front, cartId } = await context();
  if (!parsed.success || !cartId) return;
  const member = await shopMember(front);
  await withTenant(db, front.shop.tenantId, async (tx) => {
    const cart = await getCart(tx, cartId, front.shop.shopId, member);
    const line = cart?.lines.find((l) => l.offer?.id === parsed.data.offerId);
    if (!line) return;
    if (parsed.data.action === "confirm") {
      if (line.offer?.problem === "price_changed")
        await confirmOfferPrice(tx, cartId, parsed.data.offerId, line.priceGross);
      return;
    }
    try {
      await offerToRegular(tx, front.shop.tenantId, cartId, parsed.data.offerId);
    } catch (error) {
      // Normal nicht (mehr) zu haben – die Position ist weg, der Korb zeigt den Rest
      if (!(error instanceof CartError)) throw error;
    }
  });
}

/** In den Korb; `sellingPlanId` = im Abo (Sprint S2), null = Einmalkauf */
export async function addToCartAction(
  variantId: string,
  quantity = 1,
  sellingPlanId: string | null = null,
  /**
   * „Jetzt abonnieren“: nur hinzufügen, wenn diese Position (Variante und Plan) noch fehlt – wer
   * von der Kasse zurückkommt und erneut klickt, bekommt nicht ein zweites Stück
   */
  onlyIfMissing = false,
  /** Abo-Box zum Selbstzusammenstellen (S7): gewählte Artikel */
  picks: { variantId: string; quantity: number }[] | null = null,
): Promise<AddResult> {
  const parsed = z
    .object({
      variantId: z.uuid(),
      quantity: z.number().int().min(1).max(99),
      sellingPlanId: z.uuid().nullable(),
      picks: z
        .array(z.object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(99) }))
        .max(50)
        .nullable(),
    })
    .safeParse({ variantId, quantity, sellingPlanId, picks });
  if (!parsed.success) return { ok: false, error: "Ungültige Auswahl." };
  const { front, jar, name, cartId } = await context();
  const { tenantId, shopId } = front.shop;
  const member = Boolean(await shopMember(front));
  try {
    const result = await withTenant(db, tenantId, async (tx) => {
      const id = await cartFor(tx, tenantId, shopId, cartId);
      if (onlyIfMissing) {
        const cart = await getCart(tx, id, shopId);
        const present = cart?.lines.some(
          (l) =>
            l.variantId === parsed.data.variantId &&
            (l.plan?.id ?? null) === parsed.data.sellingPlanId,
        );
        if (present) return { id, clamped: false };
      }
      const added = await addToCart(
        tx,
        tenantId,
        id,
        parsed.data.variantId,
        parsed.data.quantity,
        parsed.data.sellingPlanId,
        parsed.data.picks,
        member,
      );
      return { id, ...added };
    });
    if (result.id !== cartId) jar.set(name, result.id, CART_COOKIE_OPTIONS);
    return { ok: true, clamped: result.clamped };
  } catch (error) {
    if (error instanceof CartError) return { ok: false, error: CART_ERRORS[error.code] };
    if (error instanceof BoxError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Abo-Intervall einer Position wechseln (anderer Plan); gleiche Positionen werden zusammengelegt */
export async function setPlanAction(
  variantId: string,
  from: string | null,
  to: string,
): Promise<void> {
  const parsed = z
    .object({ variantId: z.uuid(), from: z.uuid().nullable(), to: z.uuid() })
    .safeParse({ variantId, from, to });
  const { front, cartId } = await context();
  if (!parsed.success || !cartId) return;
  await withTenant(db, front.shop.tenantId, async (tx) => {
    if (!(await getCart(tx, cartId, front.shop.shopId))) return;
    try {
      await setCartPlan(
        tx,
        front.shop.tenantId,
        cartId,
        parsed.data.variantId,
        parsed.data.from,
        parsed.data.to,
      );
    } catch (error) {
      // Plan passt nicht (mehr) – Position bleibt, wie sie war; der Korb zeigt den Grund
      if (!(error instanceof CartError)) throw error;
    }
  });
}

/** Menge einer Position setzen; `sellingPlanId` null = Einmalkauf */
export async function setQuantityAction(
  variantId: string,
  quantity: number,
  sellingPlanId: string | null = null,
  /** Position aus einem Angebot je Charge */
  offerId: string | null = null,
): Promise<void> {
  const parsed = z
    .object({
      variantId: z.uuid(),
      quantity: z.number().int().min(0).max(99),
      sellingPlanId: z.uuid().nullable(),
      offerId: z.uuid().nullable(),
    })
    .safeParse({ variantId, quantity, sellingPlanId, offerId });
  const { front, cartId } = await context();
  if (!parsed.success || !cartId) return;
  await withTenant(db, front.shop.tenantId, async (tx) => {
    if (await getCart(tx, cartId, front.shop.shopId))
      await setCartQuantity(
        tx,
        cartId,
        parsed.data.variantId,
        parsed.data.quantity,
        parsed.data.sellingPlanId,
        parsed.data.offerId,
      );
  });
}

export async function setCountryAction(country: string): Promise<void> {
  const { front, cartId } = await context();
  if (!/^[A-Z]{2}$/.test(country) || !cartId) return;
  await withTenant(db, front.shop.tenantId, async (tx) => {
    if (await getCart(tx, cartId, front.shop.shopId)) await setCartCountry(tx, cartId, country);
  });
}

/**
 * Rabattcode im Korb setzen bzw. entfernen (P2, leer = entfernen). Ob er gilt, zeigt der Korb –
 * hier nur Form und Länge. Ohne Korb gibt es nichts, worauf er wirken könnte.
 */
export async function setDiscountCodeAction(code: string): Promise<void> {
  const parsed = z.string().trim().max(40).safeParse(code);
  const { front, cartId } = await context();
  if (!parsed.success || !cartId || !/^[0-9a-f-]{36}$/.test(cartId)) return;
  await withTenant(db, front.shop.tenantId, async (tx) => {
    if (await getCart(tx, cartId, front.shop.shopId))
      await setCartDiscountCode(tx, cartId, parsed.data || null);
  });
}
