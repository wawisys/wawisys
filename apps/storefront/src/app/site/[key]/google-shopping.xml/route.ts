import {
  buildGoogleFeed,
  GOOGLE_SHOPPING_APP_ID,
  googleFeedXml,
} from "@wawisys/apps/google-shopping";
import { isAppInstalled, listFeedProducts, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopBase, shopOrigin } from "@/lib/front";

const NOT_FOUND = () => new Response("Nicht gefunden", { status: 404 });

/**
 * App „Google Shopping“: Produktfeed als XML für Google Merchant Center (geplanter Abruf), auch
 * für Meta-, Pinterest- und Microsoft-Kataloge. Öffentlich wie die Artikel im Shop (Len, 30.12.);
 * nur im eröffneten Shop mit installierter App. 1 Stunde zwischengespeichert.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front || front.shop.status !== "live" || front.preview || front.drafts) return NOT_FOUND();
  const products = await withTenant(db, front.shop.tenantId, async (tx) =>
    (await isAppInstalled(tx, GOOGLE_SHOPPING_APP_ID)) ? listFeedProducts(tx) : null,
  );
  if (!products) return NOT_FOUND();
  const base = await shopBase();
  // Links immer auf die Hauptadresse, auch wenn Google den Feed über die Subdomain abruft
  const origin =
    front.primaryDomain && base === "" ? `https://${front.primaryDomain}` : await shopOrigin();
  const ctx = {
    shopOrigin: origin,
    mediaOrigin: base && origin.endsWith(base) ? origin.slice(0, -base.length) : origin,
    shopName: front.shop.name,
  };
  return new Response(googleFeedXml(buildGoogleFeed(products, ctx).items, ctx), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Robots-Tag": "noindex",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
