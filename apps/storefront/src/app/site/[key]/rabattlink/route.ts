import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createCart, getCart, setCartDiscountCode, withTenant } from "@wawisys/db";
import { CART_COOKIE_OPTIONS, cartCookieName } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront, primaryRedirect, shopBase, shopOrigin } from "@/lib/front";

/*
 * Rabattcode per Link (Sprint P2): Der Proxy schickt jedes …?rabatt=CODE hierher (Code und Ziel
 * als Header x-rabatt-code und x-rabatt-weiter). Der Code kommt
 * in den Korb (auch in einen neuen, leeren), dann geht es ohne den Parameter zur Seite zurück –
 * z. B. /?rabatt=WILLKOMMEN10 oder /kaufen?sku=…&rabatt=… Ob der Code gilt, zeigt der Korb.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new NextResponse("Shop nicht gefunden", { status: 404 });
  // Subdomain mit eigener Domain: erst dorthin, sonst läge der Korb unter der falschen Adresse
  const target = await primaryRedirect(front, key);
  if (target) return NextResponse.redirect(target, 302);

  const h = await headers();
  const code = (h.get("x-rabatt-code") ?? "").trim().slice(0, 40);
  const next = h.get("x-rabatt-weiter") ?? "/";
  // Nur Pfade im eigenen Shop – kein Weiterleiten auf fremde Seiten
  const path = /^\/(?![/\\])[^\\]*$/.test(next) ? next : "/";
  const response = NextResponse.redirect(
    new URL(`${await shopBase()}${path}`, await shopOrigin()),
    302,
  );
  response.headers.set("Cache-Control", "no-store");
  if (!code) return response;

  const { tenantId, shopId } = front.shop;
  const name = cartCookieName(shopId);
  const cartId = (await cookies()).get(name)?.value ?? null;
  const id = await withTenant(db, tenantId, async (tx) => {
    let id =
      cartId && /^[0-9a-f-]{36}$/.test(cartId) && (await getCart(tx, cartId, shopId))
        ? cartId
        : null;
    id ??= await createCart(tx, tenantId, shopId);
    await setCartDiscountCode(tx, id, code);
    return id;
  });
  if (id !== cartId) response.cookies.set(name, id, CART_COOKIE_OPTIONS);
  return response;
}
