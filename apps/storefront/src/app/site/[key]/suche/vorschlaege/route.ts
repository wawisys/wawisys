import {
  clientIp,
  correctStorefrontSearch,
  countStorefrontProducts,
  suggestStorefrontProducts,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { cleanSearch } from "@wawisys/db/storefront-search";
import { pickWidth } from "@wawisys/media/srcset";
import { db } from "@/lib/db";
import { getFront, shopBase } from "@/lib/front";
import { withGroupPrices } from "@/lib/group-prices";
import { shopMember } from "@/lib/portal";
import type { SuggestResponse } from "@/lib/suggest";

/*
 * Vorschläge zum Suchfeld: die sechs besten Treffer. Dieselben Artikel wie auf der Ergebnisseite
 * (nur aktive, „nur für Mitglieder“ nur für Mitglieder), Preise der Kundengruppe.
 */

const LIMIT = 6;
const PER_MINUTE = 120;

const json = (body: SuggestResponse | { error: string }, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const front = await getFront((await params).key);
  if (!front) return json({ error: "Nicht gefunden" }, 404);
  const q = cleanSearch(new URL(request.url).searchParams.get("q"));
  if (q.length < 2) return json({ q, corrected: null, total: 0, items: [] });
  const ip = clientIp(request.headers.get("x-real-ip"));
  if (ip && takeToken(`suche:${front.shop.shopId}:${ip}`, PER_MINUTE) !== true)
    return json({ error: "Zu viele Anfragen" }, 429);
  const base = await shopBase();
  const member = Boolean(await shopMember(front));
  const found = await withTenant(db, front.shop.tenantId, async (tx) => {
    let total = await countStorefrontProducts(tx, { q, member });
    const corrected = total === 0 ? await correctStorefrontSearch(tx, q, member) : null;
    if (corrected) total = await countStorefrontProducts(tx, { q: corrected, member });
    const cards =
      total > 0
        ? await suggestStorefrontProducts(tx, corrected ?? q, { limit: LIMIT, member })
        : [];
    return { total, corrected, cards };
  });
  const cards = await withGroupPrices(front, found.cards);
  return json({
    q,
    corrected: found.corrected,
    total: found.total,
    items: cards.map((c) => ({
      title: c.title,
      href: `${base}/produkt/${c.slug}`,
      price: `${c.maxPrice > c.minPrice ? "ab " : ""}${formatPrice(c.minPrice)}${c.net ? " netto" : ""}`,
      image: c.cover ? `/media/${c.cover.basePath}-${pickWidth(c.cover, 160)}.webp` : null,
      match: c.match,
    })),
  });
}
