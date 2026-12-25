import { getReviewSettings, listContentSitemap, listSitemap, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { getFront, primaryRedirect, shopOrigin } from "@/lib/front";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** sitemap.xml je Shop: Start, Kategorien, Artikel (nur aktive), Inhaltsseiten, Blog und Bewertungen */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const front = await getFront(key);
  if (!front) return new Response("Nicht gefunden", { status: 404 });
  const target = await primaryRedirect(front, key);
  if (target) return Response.redirect(target, 308);
  const origin = await shopOrigin();
  const { data, content, reviews } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    data: await listSitemap(tx),
    // Inhaltsseiten und Blog (U3)
    content: await listContentSitemap(tx),
    // Seite „Alle Bewertungen“ (R4)
    reviews: (await getReviewSettings(tx)).enabled,
  }));
  const urls = [
    `<url><loc>${escape(origin)}/</loc></url>`,
    `<url><loc>${escape(origin)}/alle</loc></url>`,
    ...(reviews ? [`<url><loc>${escape(origin)}/bewertungen</loc></url>`] : []),
    ...data.categories.map(
      (slug) => `<url><loc>${escape(`${origin}/kategorie/${slug}`)}</loc></url>`,
    ),
    ...data.products.map(
      (p) =>
        `<url><loc>${escape(`${origin}/produkt/${p.slug}`)}</loc><lastmod>${p.updatedAt.toISOString()}</lastmod></url>`,
    ),
    ...content.map(
      (c) =>
        `<url><loc>${escape(`${origin}${c.path}`)}</loc><lastmod>${c.updatedAt.toISOString()}</lastmod></url>`,
    ),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// Hängt vom Host der Anfrage ab – nie beim Build vorab erzeugen
export const dynamic = "force-dynamic";
