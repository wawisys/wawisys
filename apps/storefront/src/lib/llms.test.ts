import { describe, expect, it } from "vitest";
import type { SeoEntry } from "@wawisys/db/seo";
import { LLMS_MAX_PRODUCTS, llmsTxt } from "./llms";

const entry = (patch: Partial<SeoEntry>): SeoEntry => ({
  kind: "product",
  id: "p",
  name: "Salz",
  path: "/produkt/salz",
  seoTitle: "",
  seoDescription: "",
  seoKeyword: "",
  faq: [],
  text: null,
  autoDescription: "",
  words: null,
  imagesWithoutAlt: 0,
  longAlts: 0,
  noindex: null,
  ...patch,
});

describe("llms.txt", () => {
  it("Name, Beschreibung, Fragen der Startseite und Seiten je Art", () => {
    const text = llmsTxt({
      shopName: "Salzladen",
      origin: "https://salz.example",
      entries: [
        entry({
          kind: "home",
          path: "/",
          seoDescription: "Salz aus den Alpen.",
          faq: [{ q: "Wie schnell liefert ihr?", a: "In 1–3 Werktagen." }],
        }),
        entry({ kind: "category", name: "Gewürze", path: "/kategorie/gewuerze" }),
        entry({ seoDescription: "Grobes Bergkernsalz." }),
        entry({ name: "Nur Mitglieder", noindex: "nur für Mitglieder" }),
      ],
    });
    expect(text).toContain("# Salzladen\n\n> Salz aus den Alpen.");
    expect(text).toContain("## Häufige Fragen\n\n- **Wie schnell liefert ihr?** In 1–3 Werktagen.");
    expect(text).toContain("## Kategorien\n\n- [Gewürze](https://salz.example/kategorie/gewuerze)");
    expect(text).toContain("- [Salz](https://salz.example/produkt/salz): Grobes Bergkernsalz.");
    expect(text).not.toContain("Nur Mitglieder");
    expect(text).not.toContain("## Blog");
  });

  it("kürzt große Kataloge und verweist auf die Sitemap", () => {
    const many = Array.from({ length: LLMS_MAX_PRODUCTS + 5 }, (_, i) =>
      entry({ id: `p${i}`, name: `Artikel ${i}` }),
    );
    const text = llmsTxt({ shopName: "S", origin: "https://s.example", entries: many });
    expect(text.match(/\]\(https:\/\/s\.example\/produkt/g)).toHaveLength(LLMS_MAX_PRODUCTS);
    expect(text).toContain("https://s.example/sitemap.xml");
  });
});
