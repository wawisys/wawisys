import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addToCart,
  BoxError,
  CartError,
  createCart,
  eq,
  getCart,
  schema,
  withTenant,
} from "@wawisys/db";
import { CART_COOKIE_OPTIONS, cartCookieName } from "@/lib/cart";
import { db } from "@/lib/db";
import { getFront, primaryRedirect, shopBase, shopOrigin } from "@/lib/front";
import { shopMember } from "@/lib/portal";

/*
 * Direktlink zur Kasse (Sprint S9, Schritt 3): /kaufen?sku=…&abo=<Plan-ID>&menge=2 legt den Artikel
 * (optional im Abo) in den Korb und öffnet die Kasse – für Mails, Social Media, QR-Codes. Liegt
 * dieselbe Position schon im Korb, kommt sie nicht ein zweites Mal dazu. Geht es nicht (ausverkauft,
 * Plan passt nicht), führt der Link zur Produktseite.
 */

const input = z.object({
  sku: z.string().trim().min(1).max(100),
  abo: z.uuid().nullable(),
  menge: z.coerce.number().int().min(1).max(99).default(1),
});

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new NextResponse("Shop nicht gefunden", { status: 404 });
  const url = new URL(request.url);
  const target = await primaryRedirect(front, key);
  if (target) return NextResponse.redirect(`${target.replace(/\/$/, "")}/kaufen${url.search}`, 302);

  const origin = await shopOrigin();
  const base = await shopBase();
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(`${base}${path}`, origin), 302);
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
  const parsed = input.safeParse({
    sku: url.searchParams.get("sku") ?? "",
    abo: url.searchParams.get("abo") || null,
    menge: url.searchParams.get("menge") ?? undefined,
  });
  if (!parsed.success) return go("/");

  const { tenantId, shopId } = front.shop;
  const name = cartCookieName(shopId);
  const jar = await cookies();
  const cartId = jar.get(name)?.value ?? null;
  const member = Boolean(await shopMember(front));
  const found = await withTenant(db, tenantId, async (tx) => {
    const [row] = await tx
      .select({ variantId: schema.variants.id, slug: schema.products.slug })
      .from(schema.variants)
      .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
      .where(eq(schema.variants.sku, parsed.data.sku));
    return row ?? null;
  });
  if (!found) return go("/");

  try {
    const id = await withTenant(db, tenantId, async (tx) => {
      let id =
        cartId && /^[0-9a-f-]{36}$/.test(cartId) && (await getCart(tx, cartId, shopId))
          ? cartId
          : null;
      id ??= await createCart(tx, tenantId, shopId);
      const cart = await getCart(tx, id, shopId);
      const present = cart?.lines.some(
        (l) => l.variantId === found.variantId && (l.plan?.id ?? null) === parsed.data.abo,
      );
      if (!present) {
        await addToCart(
          tx,
          tenantId,
          id,
          found.variantId,
          parsed.data.menge,
          parsed.data.abo,
          null,
          member,
        );
      }
      return id;
    });
    const response = go("/kasse");
    if (id !== cartId) response.cookies.set(name, id, CART_COOKIE_OPTIONS);
    return response;
  } catch (error) {
    if (error instanceof CartError || error instanceof BoxError)
      return go(`/produkt/${found.slug}`);
    throw error;
  }
}
