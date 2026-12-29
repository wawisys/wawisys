import { seoOverview, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, primaryRedirect, shopOrigin } from "@/lib/front";
import { llmsTxt } from "@/lib/llms";

/** llms.txt je Shop (GEO): nur für den geöffneten Shop, der in Suchmaschinen erscheinen darf */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front || front.shop.status !== "live" || !front.searchIndexing)
    return new Response("Nicht gefunden", { status: 404 });
  const target = await primaryRedirect(front, key);
  if (target) return Response.redirect(target, 308);
  const overview = await withTenant(db, front.shop.tenantId, (tx) => seoOverview(tx));
  if (!overview) return new Response("Nicht gefunden", { status: 404 });
  const body = llmsTxt({
    shopName: front.shop.name,
    origin: await shopOrigin(),
    entries: overview.entries,
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
