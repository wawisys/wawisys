import { describe, expect, it } from "vitest";
import {
  blogPath,
  contentPath,
  contentSitemap,
  embedFor,
  extractMain,
  htmlToContent,
  legalPage,
  parseSitemap,
} from "./content-html.js";
import { wordpressContent } from "./wordpress-content.js";

const BASE = "https://alter-shop.de/ueber-uns/";

describe("HTML → Textformat (U3b)", () => {
  it("Überschriften, Absätze, fett, Links, Listen, Bilder, Videos", () => {
    const { body, images } = htmlToContent(
      `<h2>Wer wir sind</h2><p>Wir sind <strong>Nordfaden</strong> aus Berlin.<br>Seit 2019 &amp; mit Liebe.</p>
       <ul><li>Meersalz</li><li><a href="/produkt/bergsalz">Bergsalz</a></li></ul>
       <ol><li>Bestellen</li><li>Genießen</li></ol>
       <figure><img src="/wp-content/uploads/laden.jpg" alt="Unser Laden"><figcaption>Der Laden</figcaption></figure>
       <p><a href="https://instagram.com/nordfaden">Instagram</a> · <a href="javascript:alert(1)">böse</a></p>
       <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
       <script>alert(1)</script><nav>Menü</nav>`,
      BASE,
    );
    expect(body).toBe(
      [
        "# Wer wir sind",
        "",
        "Wir sind **Nordfaden** aus Berlin.",
        "",
        "Seit 2019 & mit Liebe.",
        "",
        "- Meersalz",
        "- [Bergsalz](/produkt/bergsalz)",
        "",
        "1. Bestellen",
        "2. Genießen",
        "",
        "![Unser Laden](wws-image:0)",
        "",
        "Der Laden",
        "",
        "[Instagram](https://instagram.com/nordfaden) · böse",
        "",
        "@youtube(dQw4w9WgXcQ)",
      ].join("\n"),
    );
    expect(images).toEqual(["https://alter-shop.de/wp-content/uploads/laden.jpg"]);
    expect(body).not.toContain("alert");
    expect(body).not.toContain("Menü");
  });

  it("WordPress-Shortcodes fallen weg", () => {
    expect(htmlToContent("<p>[woocommerce_cart]</p>", BASE).body).toBe("");
    expect(htmlToContent('<p>Schreib uns: [contact-form-7 id="5"] Danke</p>', BASE).body).toBe(
      "Schreib uns: Danke",
    );
  });

  it("Einbettungen erkennen", () => {
    expect(embedFor("https://youtu.be/dQw4w9WgXcQ")).toBe("@youtube(dQw4w9WgXcQ)");
    expect(embedFor("https://player.vimeo.com/video/123456789?h=x")).toBe("@vimeo(123456789)");
    expect(embedFor("https://www.google.com/maps?q=Hauptstr.%201%2C%20Berlin&output=embed")).toBe(
      "@maps(Hauptstr. 1, Berlin)",
    );
    expect(embedFor("https://evil.example/embed")).toBeNull();
  });

  it("Hauptinhalt einer Seite, Datum, Titel", () => {
    const page = extractMain(
      `<html><head><title>FAQ | Alter Shop</title><meta name="description" content="Fragen"></head>
       <body><header>Kopf</header><main><h1>Häufige Fragen</h1><p>Antwort</p></main>
       <footer>Fuß</footer><time datetime="2024-05-01T10:00:00Z"></time></body></html>`,
    );
    expect(page.title).toBe("Häufige Fragen");
    expect(page.html).not.toContain("Häufige Fragen");
    expect(htmlToContent(page.html, BASE).body).toBe("Antwort");
    expect(page.date?.toISOString()).toBe("2024-05-01T10:00:00.000Z");
    expect(page.description).toBe("Fragen");
  });

  it("Sitemap, Inhaltsseiten, Blog, Rechtsseiten", () => {
    const index = parseSitemap(
      `<sitemapindex><sitemap><loc>https://a.de/sitemap_products_1.xml</loc></sitemap><sitemap><loc>https://a.de/sitemap_pages_1.xml</loc></sitemap><sitemap><loc>https://a.de/sitemap_blogs_1.xml</loc></sitemap></sitemapindex>`,
    );
    expect(index.sitemaps.filter(contentSitemap)).toEqual([
      "https://a.de/sitemap_pages_1.xml",
      "https://a.de/sitemap_blogs_1.xml",
    ]);
    expect(
      parseSitemap("<urlset><url><loc>https://a.de/pages/faq</loc></url></urlset>").pages,
    ).toEqual(["https://a.de/pages/faq"]);
    expect(contentPath("/pages/faq")).toBe(true);
    expect(contentPath("/products/salz")).toBe(false);
    expect(contentPath("/my-account/")).toBe(false);
    expect(blogPath("/blogs/news/salz-lagern")).toBe(true);
    expect(blogPath("/2024/05/salz/")).toBe(true);
    expect(blogPath("/pages/faq")).toBe(false);
    expect(legalPage("/pages/impressum", "Impressum")).toBe(true);
    expect(legalPage("/policies/privacy-policy", "Privacy")).toBe(true);
    expect(legalPage("/pages/faq", "FAQ")).toBe(false);
    expect(legalPage("/allgemeine-geschaeftsbedingungen/", "Allgemeine Geschäftsbedingungen")).toBe(
      true,
    );
    expect(contentPath("/mein-konto/")).toBe(false);
  });
});

describe("WordPress REST", () => {
  it("blättert, liest Pfad, Titel und Datum", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      const page = Number(new URL(url).searchParams.get("page"));
      if (page > 1)
        return new Response(JSON.stringify({ code: "rest_post_invalid_page_number" }), {
          status: 400,
        });
      return new Response(
        JSON.stringify([
          {
            id: 7,
            slug: "ueber-uns",
            link: "https://alter-shop.de/ueber-uns/",
            title: { rendered: "&Uuml;ber uns" },
            content: { rendered: "<p>Hallo</p>" },
            excerpt: { rendered: "<p>Kurz &hellip;</p>" },
            date: "2024-01-02T03:04:05",
          },
        ]),
      );
    }) as unknown as typeof fetch;
    const all = [];
    for await (const batch of wordpressContent("https://alter-shop.de/", "page", fake))
      all.push(...batch);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ path: "/ueber-uns/", slug: "ueber-uns", excerpt: "Kurz …" });
    expect(calls[0]).toContain("/wp-json/wp/v2/pages?per_page=50&page=1");
  });
});
