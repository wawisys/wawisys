import { describe, expect, it } from "vitest";
import {
  checkMenu,
  defaultMenu,
  resolveMenu,
  withRequired,
  type MenuItem,
  type MenuSources,
} from "./menu-rules.js";

const sources: MenuSources = {
  categories: [
    { id: "c1", name: "Salz", slug: "salz" },
    { id: "c2", name: "Gewürze", slug: "gewuerze" },
  ],
  pages: [
    { id: "p1", title: "Über uns", slug: "ueber-uns", menu: "header" },
    { id: "p2", title: "FAQ", slug: "faq", menu: "footer" },
    { id: "p3", title: "Versand", slug: "versand", menu: "none" },
  ],
  posts: [{ id: "b1", title: "Salz richtig lagern", slug: "salz-lagern" }],
  subscriptions: true,
};

const hrefs = (items: MenuItem[], s = sources) => resolveMenu(items, s).map((l) => l.href);

describe("defaultMenu", () => {
  it("Kopfzeile wie bisher: Kategorien, Alle Artikel, Seiten für die Kopfzeile", () => {
    expect(hrefs(defaultMenu("header", sources))).toEqual([
      "/kategorie/salz",
      "/kategorie/gewuerze",
      "/alle",
      "/ueber-uns",
    ]);
  });

  it("viele Kategorien: unter „Kategorien“ wie im Shop, oben bleibt Platz, speicherbar", () => {
    const many: MenuSources = {
      ...sources,
      categories: Array.from({ length: 16 }, (_, i) => ({
        id: `k${i}`,
        name: `Kategorie ${i}`,
        slug: `kategorie-${i}`,
      })),
    };
    const items = defaultMenu("header", many);
    const links = resolveMenu(items, many);
    expect(links.map((l) => `${l.label} ${l.href}`)).toEqual([
      "Kategorien /alle",
      "Alle Artikel /alle",
      "Über uns /ueber-uns",
    ]);
    expect(links[0]!.children).toHaveLength(16);
    expect(checkMenu("header", items)).toBeNull();
  });

  const LEGAL = ["/impressum", "/agb", "/widerruf", "/datenschutz", "/versand-zahlung"];

  it("Fußzeile 1: Seiten, Blog (sobald es Beiträge gibt) und alle Rechtsseiten", () => {
    expect(hrefs(defaultMenu("footer", sources))).toEqual(["/faq", "/blog", ...LEGAL]);
    expect(hrefs(defaultMenu("footer", { ...sources, posts: [] }))).toEqual(["/faq", ...LEGAL]);
  });

  it("Fußzeile 2: Widerruf immer, Kündigung und Mein Abo nur mit Abos", () => {
    expect(resolveMenu(defaultMenu("footer2", sources), sources).map((l) => l.label)).toEqual([
      "Vertrag widerrufen",
      "Verträge hier kündigen",
      "Mein Abo",
    ]);
    const without = { ...sources, subscriptions: false };
    expect(hrefs(defaultMenu("footer2", without), without)).toEqual(["/vertrag-widerrufen"]);
  });
});

describe("resolveMenu", () => {
  it("eigene Beschriftung, Beitrag, eigene Links", () => {
    const links = resolveMenu(
      [
        { id: "1", kind: "category", ref: "c1", label: "Unser Salz" },
        { id: "2", kind: "post", ref: "b1" },
        { id: "3", kind: "link", label: "Instagram", href: "https://instagram.com/nordfaden" },
        { id: "4", kind: "link", label: "Kontakt", href: "/seite/versand" },
      ],
      sources,
    );
    expect(links.map((l) => [l.label, l.href, l.external])).toEqual([
      ["Unser Salz", "/kategorie/salz", false],
      ["Salz richtig lagern", "/blog/salz-lagern", false],
      ["Instagram", "https://instagram.com/nordfaden", true],
      ["Kontakt", "/seite/versand", false],
    ]);
  });

  it("fehlende Ziele fallen weg, ihr Untermenü rückt hoch", () => {
    const links = resolveMenu(
      [
        {
          id: "1",
          kind: "page",
          ref: "offline",
          children: [{ id: "2", kind: "category", ref: "c2" }],
        },
        { id: "3", kind: "link", label: "Böse", href: "javascript:alert(1)" },
        { id: "4", kind: "blog" },
      ],
      { ...sources, posts: [] },
    );
    expect(links.map((l) => l.href)).toEqual(["/kategorie/gewuerze"]);
  });

  it("Untermenü bleibt unter seinem Eintrag", () => {
    const [shop] = resolveMenu(
      [
        {
          id: "1",
          kind: "all",
          label: "Shop",
          children: [
            { id: "2", kind: "category", ref: "c1" },
            { id: "3", kind: "category", ref: "weg" },
          ],
        },
      ],
      sources,
    );
    expect(shop!.label).toBe("Shop");
    expect(shop!.children.map((c) => c.href)).toEqual(["/kategorie/salz"]);
  });
});

describe("checkMenu", () => {
  it("lässt ein gültiges Menü durch", () => {
    expect(checkMenu("header", defaultMenu("header", sources))).toBeNull();
  });

  it("Grenzen und Fehler mit deutscher Meldung", () => {
    const many = Array.from({ length: 13 }, (_, i): MenuItem => ({ id: `${i}`, kind: "all" }));
    expect(checkMenu("header", many)).toMatch(/Höchstens 12/);
    expect(
      checkMenu(
        "footer",
        withRequired("footer", [{ id: "1", kind: "all", children: [{ id: "2", kind: "all" }] }]),
      ),
    ).toMatch(/Fußzeile 1 hat keine Untermenüs/);
    expect(
      checkMenu("header", [
        {
          id: "1",
          kind: "all",
          children: [{ id: "2", kind: "all", children: [{ id: "3", kind: "all" }] }],
        },
      ]),
    ).toMatch(/eine Ebene/);
    expect(checkMenu("header", [{ id: "1", kind: "page" }])).toMatch(/ohne Ziel/);
    expect(checkMenu("header", [{ id: "1", kind: "link", label: "X", href: "ftp://x" }])).toMatch(
      /https:\/\//,
    );
    expect(checkMenu("header", [{ id: "1", kind: "link", href: "/a" }])).toMatch(
      /ohne Beschriftung/,
    );
    expect(checkMenu("header", [{ id: "1", kind: "all", label: "x".repeat(41) }])).toMatch(
      /40 Zeichen/,
    );
  });

  it("Pflichteinträge: fehlen nicht, Wortlaut fest, Rechtsseiten nur unten", () => {
    expect(checkMenu("footer", [{ id: "1", kind: "all" }])).toMatch(
      /Pflichteintrag fehlt.*Impressum/,
    );
    expect(checkMenu("footer2", [{ id: "1", kind: "withdraw" }])).toMatch(/Verträge hier kündigen/);
    expect(checkMenu("footer", defaultMenu("footer", sources))).toBeNull();
    expect(checkMenu("header", [{ id: "1", kind: "legal", ref: "terms" }])).toMatch(/Fußzeile 1/);
    const [renamed] = resolveMenu([{ id: "1", kind: "withdraw", label: "Zurück" }], sources);
    expect(renamed!.label).toBe("Vertrag widerrufen");
  });
});

describe("withRequired", () => {
  it("hängt fehlende Pflichteinträge an, ohne vorhandene zu doppeln", () => {
    const items = withRequired("footer2", [{ id: "x", kind: "cancel" }]);
    expect(items.map((i) => i.kind)).toEqual(["cancel", "withdraw"]);
    expect(withRequired("footer", defaultMenu("footer", sources))).toHaveLength(7);
  });
});

describe("Alle Bewertungen (R4)", () => {
  it("verlinkt /bewertungen nur, wenn Bewertungen an sind; eigene Beschriftung zählt", () => {
    const items: MenuItem[] = [{ id: "r", kind: "reviews" }];
    expect(hrefs(items)).toEqual([]);
    expect(resolveMenu(items, { ...sources, reviews: true })).toEqual([
      { label: "Alle Bewertungen", href: "/bewertungen", external: false, children: [] },
    ]);
    expect(
      resolveMenu([{ id: "r", kind: "reviews", label: "Kundenstimmen" }], {
        ...sources,
        reviews: true,
      })[0]!.label,
    ).toBe("Kundenstimmen");
    expect(checkMenu("header", items)).toBeNull();
  });
});
