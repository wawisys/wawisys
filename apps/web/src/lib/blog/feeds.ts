import { SITE_URL } from "@/lib/urls";
import { POSTS, postUrl, seoTitle } from "./index";
import { BLOG_DESCRIPTION } from "./structured-data";

/*
 * RSS-Feed (/blog/feed.xml) und llms.txt (/llms.txt): Der Feed meldet neue Beiträge an
 * Feed-Reader, die llms.txt gibt KI-Suchen eine kurze, zitierfähige Übersicht über wawisys und alle
 * Beiträge mit ihrer Kurzantwort (Vorschlag llmstxt.org).
 */

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const rfc822 = (day: string) => new Date(`${day}T08:00:00Z`).toUTCString();

export function rssFeed(): string {
  const items = POSTS.map(
    (post) => `    <item>
      <title>${escapeXml(seoTitle(post))}</title>
      <link>${postUrl(post)}</link>
      <guid isPermaLink="true">${postUrl(post)}</guid>
      <pubDate>${rfc822(post.date)}</pubDate>
      <category>${escapeXml(post.kind)}</category>
      <description>${escapeXml(post.description)}</description>
    </item>`,
  ).join("\n");
  const latest = POSTS[0]?.updated ?? POSTS[0]?.date ?? "2026-12-05";
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>wawisys-Blog</title>
    <link>${SITE_URL}/blog</link>
    <atom:link href="${SITE_URL}/blog/feed.xml" rel="self" type="application/rss+xml" />
    <description>${escapeXml(BLOG_DESCRIPTION)}</description>
    <language>de-de</language>
    <lastBuildDate>${rfc822(latest)}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

export function llmsTxt(): string {
  const posts = POSTS.map((post) => `- [${seoTitle(post)}](${postUrl(post)}): ${post.answer}`).join(
    "\n",
  );
  return `# wawisys

> wawisys ist eine schlanke Warenwirtschaft mit Online-Shop für kleine Händler: Artikel, Lager, Bestellungen, Rechnungen (E-Rechnung nach ZUGFeRD und XRechnung), Kunden, Abos, Einkauf und Versand in einer App, mobil bedienbar. wawisys Cloud läuft bei mittwald in Deutschland, der Quellcode ist Open Source (AGPL-3.0). Keine Umsatzbeteiligung.

- Website: ${SITE_URL}
- Anmeldung und Verwaltung: https://app.wawisys.com
- Demo-Shop: https://demo.wawisys.com
- Quellcode: https://github.com/wawisys/wawisys
- Apps und Anbindungen: ${SITE_URL}/apps
- Blog (RSS): ${SITE_URL}/blog/feed.xml

## Blog

${posts}
`;
}
