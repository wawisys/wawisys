import { timingSafeEqual } from "node:crypto";
import { buildFeed, feedToCsv } from "@wawisys/apps/chatgpt-ads";
import { activeChatgptAdsSettings, listFeedProducts, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopBase, shopOrigin } from "@/lib/front";

const NOT_FOUND = () => new Response("Nicht gefunden", { status: 404 });

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * App „ChatGPT Ads“: Produktfeed als CSV unter einer geheimen Adresse
 * (/chatgpt-feed/<token>.csv), eingetragen in ChatGPT Ads → Tools → Feeds → Hosted URL.
 * Immer aktuell aus der Datenbank; 5 Minuten zwischengespeichert. Ohne App, ausgeschaltet oder
 * mit altem Token: 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string; file: string }> },
) {
  const { key, file } = await params;
  const match = /^([a-z0-9]{8,64})\.csv$/.exec(file);
  if (!match) return NOT_FOUND();
  const front = await getFront(key);
  if (!front || front.shop.status !== "live") return NOT_FOUND();
  const data = await withTenant(db, front.shop.tenantId, async (tx) => {
    const settings = await activeChatgptAdsSettings(tx);
    if (!settings?.feedEnabled || !sameToken(settings.feedToken, match[1]!)) return null;
    return { settings, products: await listFeedProducts(tx) };
  });
  if (!data) return NOT_FOUND();
  const base = await shopBase();
  // Links immer auf die Hauptadresse, auch wenn ChatGPT den Feed über die Subdomain abruft
  const origin =
    front.primaryDomain && base === "" ? `https://${front.primaryDomain}` : await shopOrigin();
  const feed = buildFeed(data.products, {
    shopOrigin: origin,
    mediaOrigin: base && origin.endsWith(base) ? origin.slice(0, -base.length) : origin,
    brand: data.settings.feedBrand || front.shop.name,
    sellerName: front.shop.name,
  });
  return new Response(feedToCsv(feed.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `inline; filename="chatgpt-feed.csv"`,
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
