import { NextResponse } from "next/server";
import { CONTENT_PREVIEW_MINUTES, contentPreviewValid } from "@wawisys/db";
import { contentPreviewCookie, getFront, primaryRedirect, shopBase, shopOrigin } from "@/lib/front";
import { secretKeys } from "@/lib/secret-keys";

/**
 * Inhalts-Vorschau aus dem Admin (Len, 13.12.): /vorschau/inhalt?t=<schlüssel>&ziel=/produkt/x
 * setzt ein Cookie für diesen Shop und öffnet das Ziel – dort sind dann auch Entwürfe und inaktive
 * Artikel sichtbar. ?ende=1 beendet die Vorschau. Mit eigener Domain erst dorthin weiterleiten,
 * ein Cookie der Subdomain gälte dort nicht.
 */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new NextResponse("Shop nicht gefunden", { status: 404 });
  const target = await primaryRedirect(front, key);
  if (target) return NextResponse.redirect(target, 302);

  const url = new URL(request.url);
  const origin = await shopOrigin();
  const base = (await shopBase()) || "/";
  const name = contentPreviewCookie(front.shop.shopId);
  const ending = url.searchParams.has("ende");
  const token = url.searchParams.get("t") ?? "";
  const valid = !ending && contentPreviewValid(token, front.shop.shopId, secretKeys());
  // Nur Pfade innerhalb des Shops, keine fremden Adressen
  const ziel = url.searchParams.get("ziel") ?? "/";
  const path = ziel.startsWith("/") && !ziel.startsWith("//") && !ziel.includes("\\") ? ziel : "/";
  const response = NextResponse.redirect(`${origin}${ending ? "/" : path}`, 302);
  if (valid) {
    response.cookies.set(name, token, {
      httpOnly: true,
      secure: origin.startsWith("https:"),
      sameSite: "lax",
      path: base,
      maxAge: CONTENT_PREVIEW_MINUTES * 60,
    });
  } else {
    response.cookies.set(name, "", { path: base, maxAge: 0 });
  }
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
