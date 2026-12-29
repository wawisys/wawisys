import { getFront, primaryRedirect, shopOrigin } from "@/lib/front";
import { robotsTxt } from "@/lib/indexing";

/** robots.txt je Shop: vor der Eröffnung alles gesperrt, danach Sitemap angeben */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new Response("Nicht gefunden", { status: 404 });
  const target = await primaryRedirect(front, key);
  if (target) return Response.redirect(target, 308);
  const body = robotsTxt(
    {
      live: front.shop.status === "live",
      searchIndexing: front.searchIndexing,
      aiCrawlers: front.aiCrawlers,
    },
    await shopOrigin(),
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
