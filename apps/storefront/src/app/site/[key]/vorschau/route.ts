import { NextResponse } from "next/server";
import { PREVIEW_HOURS, previewTheme, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getFront, previewCookie, primaryRedirect, shopBase, shopOrigin } from "@/lib/front";

/**
 * Vorschau des Design-Entwurfs (Phase G): /vorschau?t=<token> aus dem Admin setzt ein Cookie für
 * diesen Shop und öffnet die Startseite mit dem Entwurf; /vorschau?ende=1 beendet sie und führt
 * zurück zu Shop gestalten im Admin. Ein
 * ungültiges oder abgelaufenes Token führt still zum normalen Shop. Mit eigener Domain erst
 * dorthin weiterleiten – ein Cookie der Subdomain gälte dort nicht.
 */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new NextResponse("Shop nicht gefunden", { status: 404 });
  const target = await primaryRedirect(front, key);
  if (target) return NextResponse.redirect(target, 302);

  const url = new URL(request.url);
  const home = `${await shopOrigin()}/`;
  const name = previewCookie(front.shop.shopId);
  const token = url.searchParams.get("t") ?? "";
  const base = (await shopBase()) || "/";
  const valid =
    !url.searchParams.has("ende") &&
    (await withTenant(db, front.shop.tenantId, (tx) =>
      previewTheme(tx, front.shop.shopId, token),
    )) !== null;
  const ending = url.searchParams.has("ende");
  const response = NextResponse.redirect(
    ending ? new URL("/einstellungen/shop", env.APP_URL) : home,
    302,
  );
  if (valid) {
    response.cookies.set(name, token, {
      httpOnly: true,
      secure: home.startsWith("https:"),
      sameSite: "lax",
      path: base,
      maxAge: PREVIEW_HOURS * 3600,
    });
  } else {
    response.cookies.set(name, "", { path: base, maxAge: 0 });
  }
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
