import { NextResponse } from "next/server";
import { consumePortalLink, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopOrigin } from "@/lib/front";
import { isReturnPath, PORTAL_COOKIE_OPTIONS, portalCookie } from "@/lib/portal";

/*
 * Anmeldelink aus der Mail (Sprint S4): einmal und 30 Minuten gültig. Danach gilt die Sitzung als
 * Cookie. Abgelaufen, schon benutzt oder fremd: zurück zur Anmeldung mit Hinweis.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string; token: string }> },
) {
  const { key, token } = await params;
  const front = await getFront(key);
  const origin = await shopOrigin();
  if (!front) return NextResponse.redirect(`${origin}/`);
  const session = await withTenant(db, front.shop.tenantId, (tx) =>
    consumePortalLink(tx, front.shop.tenantId, token),
  );
  if (!session) return NextResponse.redirect(`${origin}/abo?link=ungueltig`);
  // Ziel nach dem Anmelden: ein Abo im Portal (Mail „Zahlungsart hinterlegen“, S5) oder eine
  // Seite nur für Mitglieder (S8)
  const next = new URL(request.url).searchParams.get("weiter");
  const target = isReturnPath(next) ? next : "/abo";
  const response = NextResponse.redirect(`${origin}${target}`);
  response.cookies.set(portalCookie(front.shop.shopId), session, PORTAL_COOKIE_OPTIONS);
  // Der Link soll nicht im Verlauf fremder Seiten landen
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
