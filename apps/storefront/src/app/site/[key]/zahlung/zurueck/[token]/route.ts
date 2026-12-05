import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCart, getOrderByToken, restoreCart, withTenant } from "@wawisys/db";
import { CART_COOKIE_OPTIONS, cartCookieName } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import { syncMolliePayment } from "@/lib/mollie-sync";

/*
 * Rückkehr von Mollie (bezahlt oder abgebrochen). Holt den Status ab – lokal gibt es keinen
 * Webhook, live ist er manchmal langsamer als der Kunde. Abgebrochen: Artikel zurück in den Korb
 * und zur Kasse; sonst zur Statusseite.
 */

const RESTORE_WINDOW_MS = 60 * 60 * 1000;

type Params = { params: Promise<{ key: string; token: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { key, token } = await params;
  const front = await getFront(key);
  const origin = await shopOrigin();
  if (!front || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    return NextResponse.redirect(`${origin}/`);
  }
  const { tenantId, shopId } = front.shop;
  const load = () => withTenant(db, tenantId, (tx) => getOrderByToken(tx, shopId, token));
  let order = await load();
  if (!order) return NextResponse.redirect(`${origin}/`);
  try {
    await syncMolliePayment(tenantId, order);
    order = (await load())!;
  } catch (error) {
    console.error("[mollie] Rückkehr:", error instanceof Error ? error.message : error);
  }

  const abandoned =
    order.paymentProvider === "mollie" &&
    order.status === "cancelled" &&
    order.cancelledAt !== null &&
    Date.now() - order.cancelledAt.getTime() < RESTORE_WINDOW_MS;
  if (!abandoned) return NextResponse.redirect(`${origin}/bestellung/${token}`);

  const jar = await cookies();
  const name = cartCookieName(shopId);
  const current = jar.get(name)?.value;
  const cartId = await withTenant(db, tenantId, async (tx) => {
    const existing =
      current && /^[0-9a-f-]{36}$/.test(current) ? await getCart(tx, current, shopId) : null;
    // Hat der Kunde inzwischen einen neuen Korb, nichts überschreiben
    if (existing && existing.lines.length > 0) return existing.id;
    return restoreCart(tx, tenantId, shopId, order.id);
  });
  const response = NextResponse.redirect(`${origin}/kasse?zahlung=abgebrochen`);
  response.cookies.set(name, cartId, CART_COOKIE_OPTIONS);
  return response;
}
