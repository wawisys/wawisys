import { describe, expect, it } from "vitest";
import { llmsTxt, rssFeed } from "./feeds";
import { POSTS, formatDate, getPost, seoTitle } from "./index";
import { parseInline, parseMarkdown, readingMinutes, type Block, type Inline } from "./markdown";
import { RENAMED_POSTS } from "./redirects";
import { postJsonLd } from "./structured-data";

const links = (blocks: Block[]): string[] =>
  blocks
    .flatMap((block): Inline[] => ("items" in block ? block.items.flat() : block.content))
    .flatMap((part) => (part.type === "link" ? [part.href] : []));

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

const inlineText = (parts: Inline[]) => parts.map((part) => part.text).join("");
const text = (block: Block) =>
  "items" in block ? block.items.map(inlineText).join(" ") : inlineText(block.content);

/** „Shop eröffnen“ → „shop-eroeffnen“ */
const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

describe("Markdown", () => {
  it("liest Überschriften, Absätze, Listen, fett und Links", () => {
    const blocks = parseMarkdown(`
      Erster Absatz
      geht weiter.

      ## Frage?

      - eins mit **fett**
      - zwei mit [Link](/blog/x)

      1. Schritt
      2. Schritt
    `);
    expect(blocks.map((b) => b.type)).toEqual(["p", "h2", "ul", "ol"]);
    expect(blocks[0]).toEqual({
      type: "p",
      content: [{ type: "text", text: "Erster Absatz geht weiter." }],
    });
    expect(parseInline("a **b** [c](https://x.de) d")).toEqual([
      { type: "text", text: "a " },
      { type: "strong", text: "b" },
      { type: "text", text: " " },
      { type: "link", text: "c", href: "https://x.de" },
      { type: "text", text: " d" },
    ]);
  });

  it("lässt HTML als Text stehen", () => {
    expect(parseInline("<script>x</script>")).toEqual([
      { type: "text", text: "<script>x</script>" },
    ]);
  });

  it("rechnet die Lesezeit mit mindestens einer Minute", () => {
    expect(readingMinutes(parseMarkdown("kurz"))).toBe(1);
    expect(readingMinutes(parseMarkdown("wort ".repeat(600)))).toBe(3);
  });
});

describe("Blogbeiträge", () => {
  it("hat mindestens 20 Beiträge mit eindeutiger, sprechender Adresse", () => {
    expect(POSTS.length).toBeGreaterThanOrEqual(20);
    const slugs = POSTS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("sortiert neueste zuerst, mit gültigen Daten", () => {
    for (const post of POSTS) {
      expect(post.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(post.date))).toBe(false);
      if (post.updated) expect(post.updated >= post.date).toBe(true);
    }
    const dates = POSTS.map((p) => p.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(formatDate("2026-12-22")).toBe("22. Dezember 2026");
  });

  describe.each(POSTS.map((post) => [post.slug, post] as const))("%s", (_slug, post) => {
    const blocks = parseMarkdown(post.body);
    const focus = post.keywords[0]?.toLowerCase() ?? "";

    it("Titel und Meta-Beschreibung passen in die Suchergebnisse", () => {
      expect(seoTitle(post).length).toBeLessThanOrEqual(60);
      expect(post.description.length).toBeGreaterThanOrEqual(120);
      expect(post.description.length).toBeLessThanOrEqual(160);
    });

    it("führt das Hauptkeyword in URL, H1, H2, Kurzantwort, Fließtext und FAQ", () => {
      expect(post.keywords.length).toBeGreaterThanOrEqual(3);
      expect(post.slug, "URL").toContain(slugify(focus));
      expect(post.title.toLowerCase(), "H1").toContain(focus);
      expect(seoTitle(post).toLowerCase(), "Titel").toContain(focus);
      expect(post.answer.toLowerCase(), "Kurzantwort").toContain(focus);
      const h2 = blocks.filter((b) => b.type === "h2").map(text);
      expect(
        h2.some((heading) => heading.toLowerCase().includes(focus)),
        "H2",
      ).toBe(true);
      const body = blocks.filter((b) => b.type !== "h2" && b.type !== "h3").map(text);
      expect(body.join(" ").toLowerCase(), "Fließtext").toContain(focus);
      const faq = post.faq.map((item) => `${item.q} ${item.a}`).join(" ");
      expect(faq.toLowerCase(), "FAQ").toContain(focus);
      expect(post.description.toLowerCase(), "Meta-Beschreibung").toContain(focus);
    });

    it("beginnt mit einer zitierfähigen Kurzantwort", () => {
      expect(words(post.answer)).toBeGreaterThanOrEqual(30);
      expect(words(post.answer)).toBeLessThanOrEqual(90);
    });

    it("gliedert mit Zwischenüberschriften, meist als Fragen", () => {
      const headings = blocks.filter((b) => b.type === "h2");
      expect(headings.length).toBeGreaterThanOrEqual(3);
      const questions = headings.filter((b) =>
        "content" in b
          ? b.content
              .map((p) => p.text)
              .join("")
              .endsWith("?")
          : false,
      );
      expect(questions.length).toBeGreaterThanOrEqual(2);
    });

    it("verlinkt mindestens zwei andere Beiträge, und jeder Link führt ans Ziel", () => {
      const all = links(blocks);
      const internal = all.filter((href) => href.startsWith("/blog/") && href !== "/blog/feed.xml");
      const targets = new Set(internal.map((href) => href.slice("/blog/".length)));
      targets.delete(post.slug);
      expect(targets.size).toBeGreaterThanOrEqual(2);
      for (const slug of targets) expect(getPost(slug), `/blog/${slug}`).toBeDefined();
      for (const href of all) expect(href).toMatch(/^(\/|https:\/\/)/);
    });

    it("hat FAQ und mindestens zwei verwandte Beiträge, die es gibt", () => {
      expect(post.faq.length).toBeGreaterThanOrEqual(2);
      for (const item of post.faq) {
        expect(item.q.endsWith("?")).toBe(true);
        expect(words(item.a)).toBeGreaterThanOrEqual(8);
      }
      expect(post.related.length).toBeGreaterThanOrEqual(2);
      expect(post.related).not.toContain(post.slug);
      for (const slug of post.related) expect(getPost(slug), slug).toBeDefined();
    });

    it("liefert BlogPosting, FAQPage, Video (falls vorhanden) und Brotkrumen", () => {
      const types = postJsonLd(post).map((item) => (item as { "@type": string })["@type"]);
      expect(types).toEqual([
        "BlogPosting",
        "FAQPage",
        ...(post.video ? ["VideoObject"] : []),
        "BreadcrumbList",
      ]);
    });
  });

  it("jeder Beitrag wird von mindestens einem anderen verlinkt", () => {
    const linked = new Set(
      POSTS.flatMap((post) =>
        [
          ...links(parseMarkdown(post.body)).map((href) => href.replace("/blog/", "")),
          ...post.related,
        ].filter((slug) => slug !== post.slug),
      ),
    );
    for (const post of POSTS) expect(linked.has(post.slug), post.slug).toBe(true);
  });
});

describe("Umbenannte Adressen", () => {
  it("leiten auf bestehende Beiträge und kollidieren mit keinem", () => {
    for (const [from, to] of Object.entries(RENAMED_POSTS)) {
      expect(getPost(from), from).toBeUndefined();
      expect(getPost(to), to).toBeDefined();
    }
  });
});

describe("Feeds", () => {
  it("RSS enthält jeden Beitrag und maskiert Sonderzeichen", () => {
    const rss = rssFeed();
    for (const post of POSTS) expect(rss).toContain(`/blog/${post.slug}</link>`);
    expect(rss).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
  });

  it("llms.txt fasst wawisys und alle Beiträge zusammen", () => {
    const text = llmsTxt();
    expect(text.startsWith("# wawisys\n")).toBe(true);
    for (const post of POSTS) expect(text).toContain(`/blog/${post.slug}`);
  });
});
