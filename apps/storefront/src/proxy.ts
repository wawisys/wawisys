import { NextResponse, type NextRequest } from "next/server";
import { BLOCKED_HTML, shopBlocked } from "./lib/blocked";
import { shopCsp } from "./lib/csp";
import { adminOrigin, EDITOR_HEADER, EDITOR_PARAM, editorToken } from "./lib/editor";
import { resolveRequest } from "./lib/host";

const BASE_DOMAIN = process.env.SHOPS_BASE_DOMAIN ?? "localhost";
const DEV = process.env.NODE_ENV === "development";
// Nur im Betrieb: der Entwicklungsserver braucht eval und WebSockets
const PRODUCTION = process.env.NODE_ENV === "production";

/**
 * Jede Anfrage → /site/<key>/<pfad>. Ob es den Shop gibt, prüft das Layout darunter (404).
 * Auch ein von außen aufgerufenes /site/… landet so unter dem Schlüssel des eigenen Hosts –
 * fremde Shops lassen sich über den Pfad nicht erreichen.
 * /media/… läuft daran vorbei: Bilder kommen für jeden Host aus demselben Speicher.
 * Die Content-Security-Policy setzt der Proxy je Shop (lib/csp.ts, Sprint K1).
 */
export async function proxy(request: NextRequest) {
  const site = resolveRequest(
    request.headers.get("host"),
    request.nextUrl.pathname,
    BASE_DOMAIN,
    DEV,
  );
  if (!site) return new NextResponse("Shop nicht gefunden", { status: 404 });
  // Vom Betreiber gesperrt (Sprint B): 503 statt 404, damit der Shop im Index bleibt
  if (await shopBlocked(site.key))
    return new NextResponse(BLOCKED_HTML, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "3600" },
    });
  const url = request.nextUrl.clone();
  url.pathname = `/site/${encodeURIComponent(site.key)}${site.pathname}`;
  // Rabattcode per Link (P2): …/irgendwo?rabatt=CODE legt ihn in den Korb und führt ohne den
  // Parameter zur Seite zurück (Route /rabattlink)
  // Basis für Links im Shop: leer bei eigener (Sub-)Domain, „/s/<slug>“ im lokalen Pfad-Modus
  const headers = new Headers(request.headers);
  headers.delete("x-rabatt-code");
  headers.delete("x-rabatt-weiter");
  const code = request.nextUrl.searchParams.get("rabatt");
  if (code !== null && request.method === "GET") {
    const rest = new URLSearchParams(request.nextUrl.searchParams);
    rest.delete("rabatt");
    const query = rest.toString();
    url.pathname = `/site/${encodeURIComponent(site.key)}/rabattlink`;
    // Als Header: die Route sieht sonst die aufgerufene Adresse, nicht die umgeschriebene
    headers.set("x-rabatt-code", code.slice(0, 40));
    headers.set("x-rabatt-weiter", `${site.pathname}${query ? `?${query}` : ""}`);
  }
  headers.set("x-shop-base", site.base);
  // Editor-Modus (Phase W): Token der Vorschau als Parameter; nie von außen als Header
  const editor = editorToken(request.nextUrl.searchParams.get(EDITOR_PARAM));
  headers.delete(EDITOR_HEADER);
  if (editor) headers.set(EDITOR_HEADER, editor);
  // Für Server-Aktionen (Warenkorb): welcher Shop ist gemeint
  headers.set("x-shop-key", site.key);
  // Für die 301 von der Subdomain zur eigenen Domain (Layout): Pfad und Query wie aufgerufen
  headers.set("x-shop-path", `${site.pathname}${request.nextUrl.search}`);
  const response = NextResponse.rewrite(url, { request: { headers } });
  if (PRODUCTION)
    response.headers.set(
      "Content-Security-Policy",
      await shopCsp(site.key, editor ? adminOrigin() : null),
    );
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon\\.svg|health$|tls-check$|media/|ocr/).*)",
  ],
};
