import { buildReviewFeed, getReviewSettings, listFeedReviews, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, shopBase, shopOrigin } from "@/lib/front";

const NOT_FOUND = () => new Response("Nicht gefunden", { status: 404 });

/**
 * Google-Feed für Produktbewertungen (R5): alle veröffentlichten Bewertungen als XML (Schema
 * 2.5), in Google Merchant Center als geplanter Abruf eingetragen. Öffentlich wie die Bewertungen
 * im Shop; nur im eröffneten Shop mit eingeschalteten Bewertungen. 1 Stunde zwischengespeichert.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front || front.shop.status !== "live" || front.preview || front.drafts) return NOT_FOUND();
  const reviews = await withTenant(db, front.shop.tenantId, async (tx) => {
    const settings = await getReviewSettings(tx);
    return settings.enabled ? listFeedReviews(tx) : null;
  });
  if (!reviews) return NOT_FOUND();
  const base = await shopBase();
  // Links immer auf die Hauptadresse, auch wenn Google den Feed über die Subdomain abruft
  const origin =
    front.primaryDomain && base === "" ? `https://${front.primaryDomain}` : await shopOrigin();
  const xml = buildReviewFeed(reviews, {
    shopOrigin: origin,
    mediaOrigin: base && origin.endsWith(base) ? origin.slice(0, -base.length) : origin,
    shopName: front.shop.name,
  });
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Robots-Tag": "noindex",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
