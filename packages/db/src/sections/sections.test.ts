import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, homeSections, resolveTheme, themeImages } from "../theme.js";
import {
  category,
  color,
  image,
  link,
  products,
  range,
  resolveField,
  resolveSettings,
  richtext,
  select,
  text,
  toggle,
} from "./fields.js";
import { legacyHome } from "./legacy.js";
import { productGridSection } from "./products.js";
import { newSection, resolveTemplate, TEMPLATE_LIMITS } from "./template.js";
import { SECTION_TYPES } from "./types.js";

const UUID = "0b6c2a8e-6a4f-4f53-9d1e-2b8f1c3d4e5f";
const IMG = { basePath: "t1/banner/abc", widths: [640, 1280], width: 1600, height: 900 };

describe("Feldtypen", () => {
  it("Text wird gekürzt, Fremdes wird zum Standard", () => {
    const f = text({ label: "T", max: 5, default: "x" });
    expect(resolveField(f, "abcdefgh")).toBe("abcde");
    expect(resolveField(f, 42)).toBe("x");
    expect(resolveField(f, undefined)).toBe("x");
    expect(resolveField(richtext({ label: "R", max: 3 }), "abcdef")).toBe("abc");
  });

  it("Bilder nur aus dem eigenen Speicher, vollständig", () => {
    const f = image({ label: "B" });
    expect(resolveField(f, IMG)).toEqual(IMG);
    expect(resolveField(f, { ...IMG, basePath: "../etc/passwd" })).toBeNull();
    expect(resolveField(f, { ...IMG, basePath: "https://fremd.example/x" })).toBeNull();
    expect(resolveField(f, { ...IMG, widths: [] })).toBeNull();
    expect(resolveField(f, { ...IMG, width: -1 })).toBeNull();
  });

  it("Produkte und Kategorien nur als UUID, ohne Doppelte, begrenzt", () => {
    expect(resolveField(category({ label: "K" }), UUID.toUpperCase())).toBe(UUID);
    expect(resolveField(category({ label: "K" }), "1; drop table")).toBeNull();
    const many = products({ label: "P", max: 2 });
    const other = UUID.replace("0b6c", "1b6c");
    const third = UUID.replace("0b6c", "2b6c");
    expect(resolveField(many, [UUID, "x", UUID, other, third])).toEqual([UUID, other]);
  });

  it("Links nur zu erlaubten Zielen", () => {
    const f = link({ label: "L" });
    expect(resolveField(f, "/kategorie/tee")).toBe("/kategorie/tee");
    expect(resolveField(f, "https://example.com")).toBe("https://example.com");
    expect(resolveField(f, "javascript:alert(1)")).toBe("");
    expect(resolveField(f, "//fremd.example")).toBe("");
    expect(resolveField(f, "  ")).toBe("");
  });

  it("Auswahl, Regler, Schalter, Farbe", () => {
    const s = select({ label: "S", options: { a: "A", b: "B" }, default: "a" });
    expect(resolveField(s, "b")).toBe("b");
    expect(resolveField(s, "c")).toBe("a");
    expect(resolveField(s, "constructor")).toBe("a");
    const r = range({ label: "R", min: 1, max: 4, default: 3 });
    expect(resolveField(r, 9)).toBe(4);
    expect(resolveField(r, 2.4)).toBe(2);
    expect(resolveField(r, Number.NaN)).toBe(3);
    expect(resolveField(toggle({ label: "T" }), "true")).toBe(false);
    const c = color({ label: "F" });
    expect(resolveField(c, "#AABBCC")).toBe("#aabbcc");
    expect(resolveField(c, "red")).toBeNull();
    expect(resolveField(c, "url(x)")).toBeNull();
  });

  it("unbekannte Felder fallen weg, fehlende bekommen den Standard", () => {
    const fields = { a: text({ label: "A", max: 10, default: "d" }) };
    expect(resolveSettings(fields, { b: "x" })).toEqual({ a: "d" });
    expect(resolveSettings(fields, ["a"])).toEqual({ a: "d" });
  });
});

describe("Vorlagen", () => {
  it("nichts gespeichert → null (dann gilt die abgeleitete Vorlage)", () => {
    expect(resolveTemplate(undefined)).toBeNull();
    expect(resolveTemplate({})).toBeNull();
    expect(resolveTemplate([])).toEqual([]);
  });

  it("unbekannte Abschnitte und Blöcke fallen weg, IDs werden eindeutig", () => {
    const t = resolveTemplate([
      { id: "a", type: "hero", settings: { title: "Hallo" } },
      { id: "a", type: "hero" },
      { id: "x", type: "gibt-es-nicht" },
      { id: "<script>", type: "text", visible: false },
      {
        id: "u",
        type: "usps",
        blocks: [
          { id: "b", type: "usp", settings: { text: "Schnell" } },
          { id: "b", type: "usp", settings: { text: "Gratis" } },
          { type: "fremd" },
        ],
      },
    ])!;
    expect(t.map((s) => s.id)).toEqual(["a", "hero-1", "text-1", "u"]);
    expect(t[0]!.settings).toMatchObject({ title: "Hallo", cta: "Jetzt entdecken", image: null });
    expect(t[2]!.visible).toBe(false);
    expect(t[3]!.blocks.map((b) => [b.id, b.settings.text])).toEqual([
      ["b", "Schnell"],
      ["usp-1", "Gratis"],
    ]);
  });

  it("Grenzen für Abschnitte und Blöcke", () => {
    const many = Array.from({ length: TEMPLATE_LIMITS.sections + 5 }, () => ({ type: "text" }));
    expect(resolveTemplate(many)).toHaveLength(TEMPLATE_LIMITS.sections);
    const usps = resolveTemplate([
      { type: "usps", blocks: Array.from({ length: 20 }, () => ({ type: "usp" })) },
    ])!;
    expect(usps[0]!.blocks).toHaveLength(SECTION_TYPES.usps.maxBlocks);
  });

  it("neuer Abschnitt mit Standardwerten und Startblöcken", () => {
    const s = newSection("usps", "neu");
    expect(s.blocks).toHaveLength(3);
    expect(newSection("latest", "n").settings).toEqual({ title: "Neu eingetroffen", count: 8 });
  });

  it("Artikel-Auswahl: „Nur lieferbare Artikel“ ist aus, bis der Händler es einschaltet", () => {
    expect(newSection("product-grid", "g").settings).toMatchObject({ onlyInStock: false });
    // Alte gespeicherte Abschnitte ohne das Feld bleiben wie bisher
    expect(resolveSettings(productGridSection.settings, { source: "neu" })).toMatchObject({
      onlyInStock: false,
    });
    expect(resolveSettings(productGridSection.settings, { onlyInStock: true })).toMatchObject({
      onlyInStock: true,
    });
  });

  it("Artikelliste mit Filtern: Standardwerte, nur im Inhalt einer Seite", () => {
    expect(newSection("product-list", "l").settings).toMatchObject({
      option: "Marke",
      optionValue: "",
      models: true,
      categories: true,
      count: 48,
    });
    expect(SECTION_TYPES["product-list"].places).toEqual(["main"]);
  });

  it("jeder Abschnitt hat Bezeichnung, Gruppe und gültige Standardwerte", () => {
    for (const def of Object.values(SECTION_TYPES)) {
      expect(def.label).not.toBe("");
      expect(resolveSettings(def.settings, {})).toBeTypeOf("object");
      for (const preset of def.presetBlocks ?? []) expect(def.blocks).toHaveProperty(preset.type);
    }
  });
});

describe("Übergang aus Phase G", () => {
  const old = resolveTheme({
    heroTitle: "Herbst",
    heroImage: IMG,
    usps: ["Schnell", "Gratis"],
    textBlock: { title: "Über uns", text: "Seit 1990" },
    sections: [
      { id: "text", visible: true },
      { id: "hero", visible: true },
      { id: "usps", visible: false },
    ],
  });

  it("ohne Vorlage wird die Startseite aus den alten Feldern abgeleitet", () => {
    expect(old.templates.home).toBeNull();
    const home = homeSections(old);
    expect(home.map((s) => [s.type, s.visible])).toEqual([
      ["text", true],
      ["hero", true],
      ["usps", false],
      ["categories", true],
      ["latest", true],
    ]);
    expect(home[1]!.settings).toMatchObject({ title: "Herbst", image: IMG });
    expect(home[2]!.blocks.map((b) => b.settings.text)).toEqual(["Schnell", "Gratis"]);
  });

  it("die abgeleitete Vorlage ist selbst gültig (Speichern ändert nichts)", () => {
    expect(resolveTemplate(legacyHome(old))).toEqual(legacyHome(old));
    expect(resolveTemplate(legacyHome(DEFAULT_THEME))).toEqual(legacyHome(DEFAULT_THEME));
  });

  it("eine gespeicherte Vorlage gilt statt der alten Felder", () => {
    const t = resolveTheme({
      heroTitle: "Alt",
      templates: { home: [{ id: "b", type: "hero", settings: { title: "Neu" } }] },
    });
    expect(homeSections(t).map((s) => s.settings.title)).toEqual(["Neu"]);
    expect(resolveTheme(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });
});

describe("Bilder eines Designs", () => {
  it("findet Bannerbild und Bilder in Vorlagen, ohne Doppelte", () => {
    const other = { ...IMG, basePath: "t1/theme/zwei" };
    const t = resolveTheme({
      heroImage: IMG,
      templates: {
        home: [
          { type: "hero", settings: { image: IMG } },
          { type: "hero", settings: { image: other } },
          { type: "text" },
        ],
      },
    });
    expect(themeImages(t).map((i) => i.basePath)).toEqual([IMG.basePath, other.basePath]);
    expect(themeImages(DEFAULT_THEME)).toEqual([]);
  });
});

describe("Artikel-Auswahl", () => {
  it("Quelle, Kategorie und Artikel werden geprüft", () => {
    const [grid] = resolveTemplate([
      {
        type: "product-grid",
        settings: { source: "auswahl", products: [UUID, "kein-uuid"], count: 99, category: "x" },
      },
    ])!;
    expect(grid!.settings).toMatchObject({
      source: "auswahl",
      products: [UUID],
      count: 24,
      category: null,
      showLink: true,
    });
    expect(
      resolveTemplate([{ type: "product-grid", settings: { source: "alles" } }])![0]!.settings
        .source,
    ).toBe("neu");
  });
});

describe("Landingpages", () => {
  const PAGE = "6f1c2a8e-6a4f-4f53-9d1e-2b8f1c3d4e5f";
  it("Vorlagen nur unter der ID einer Seite; Bilder zählen mit", () => {
    const t = resolveTheme({
      templates: {
        pages: {
          [PAGE]: [{ type: "hero", settings: { image: IMG } }],
          "keine-id": [{ type: "text" }],
          [UUID]: "kaputt",
        },
      },
    });
    expect(Object.keys(t.templates.pages)).toEqual([PAGE]);
    expect(themeImages(t).map((i) => i.basePath)).toEqual([IMG.basePath]);
    expect(resolveTheme({}).templates.pages).toEqual({});
  });
});

describe("Orte und Gruppen", () => {
  it("Abschnitte nur an erlaubten Orten; Laufband auch im Kopfbereich", () => {
    const t = resolveTheme({
      templates: {
        header: [{ type: "hero" }, { type: "announcement" }],
        footer: [{ type: "text" }],
        product: [{ type: "product-grid" }],
      },
    });
    expect(t.templates.header.map((s) => s.type)).toEqual(["announcement"]);
    expect(t.templates.footer.map((s) => s.type)).toEqual(["text"]);
    expect(t.templates.product.map((s) => s.type)).toEqual(["product-grid"]);
    expect(t.templates.category).toEqual([]);
  });

  it("neues Laufband startet mit zwei Hinweisen", () => {
    expect(newSection("announcement", "a").blocks.map((b) => b.settings.text)).toEqual([
      "Kostenloser Versand ab 30 €",
      "Jeden Monat neu",
    ]);
  });
});

describe("Abschnitte der ersten Liste (W4)", () => {
  it("neue Abschnitte starten mit gültigen Blöcken und bleiben beim Speichern gleich", () => {
    for (const type of [
      "box-tiles",
      "product-showcase",
      "promo",
      "word-rotator",
      "image-text",
      "video",
      "accordion",
      "search",
      "steps",
      "logos",
      "testimonials",
      "newsletter",
      "contact-form",
      "reviews",
    ] as const) {
      const section = newSection(type, `s-${type}`);
      expect(resolveTemplate([section])).toEqual([section]);
      expect(section.blocks.length).toBeLessThanOrEqual(SECTION_TYPES[type].maxBlocks);
    }
  });

  it("Boxen: Artikel nur als UUID, Spalten begrenzt, Farbe nur als Hex", () => {
    const [box] = resolveTemplate([
      {
        id: "b",
        type: "box-tiles",
        settings: { columns: 9, aspect: "rund" },
        blocks: [
          { id: "x", type: "box", settings: { product: "drop table", background: "red" } },
          { id: "y", type: "box", settings: { product: "AAAAAAAA-0000-4000-8000-000000000001" } },
        ],
      },
    ])!;
    expect(box!.settings).toMatchObject({ columns: 4, aspect: "hochkant" });
    expect(box!.blocks.map((b) => b.settings.product)).toEqual([
      null,
      "aaaaaaaa-0000-4000-8000-000000000001",
    ]);
    expect(box!.blocks[0]!.settings.background).toBeNull();
  });

  it("Artikel-Auswahl kennt Raster und Slider; Banner hat ein Badge", () => {
    const [grid, hero] = resolveTemplate([
      { id: "g", type: "product-grid", settings: { display: "slider" } },
      { id: "h", type: "hero", settings: { badge: "x".repeat(40) } },
    ])!;
    expect(grid!.settings.display).toBe("slider");
    expect(String(hero!.settings.badge)).toHaveLength(24);
  });

  it("Akkordeon höchstens 30 Fragen, Showcase höchstens 3 Artikel", () => {
    const many = (type: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `b${i}`, type, settings: {} }));
    const [acc, show] = resolveTemplate([
      { id: "a", type: "accordion", blocks: many("item", 40) },
      { id: "s", type: "product-showcase", blocks: many("item", 5) },
    ])!;
    expect(acc!.blocks).toHaveLength(30);
    expect(show!.blocks).toHaveLength(3);
  });
});

describe("Registry als Daten (W5)", () => {
  it("beschreibt jeden Abschnitt mit Feldern und Blöcken, ohne Funktionen", async () => {
    const { describeSections } = await import("./describe.js");
    const list = describeSections();
    expect(list.map((s) => s.type).sort()).toEqual(Object.keys(SECTION_TYPES).sort());
    const accordion = list.find((s) => s.type === "accordion")!;
    expect(accordion.blocks[0]!.settings.map((f) => f.key)).toEqual(["question", "answer"]);
    expect(JSON.parse(JSON.stringify(list))).toEqual(list);
  });
});

describe("Kontaktformular-Abschnitt (W9)", () => {
  it("startet ohne Themen, begrenzt Anzahl und Länge", () => {
    expect(newSection("contact-form", "k").blocks).toEqual([]);
    const [form] = resolveTemplate([
      {
        id: "k",
        type: "contact-form",
        blocks: Array.from({ length: 25 }, (_, i) => ({
          id: `t${i}`,
          type: "topic",
          settings: { text: "x".repeat(100) },
        })),
      },
    ])!;
    expect(form!.blocks).toHaveLength(20);
    expect(String(form!.blocks[0]!.settings.text)).toHaveLength(80);
  });
});

describe("Newsletter-Abschnitt (W4)", () => {
  it("hat keine Blöcke, Standardtexte und kürzt zu lange Eingaben", () => {
    const section = newSection("newsletter", "n");
    expect(section.blocks).toEqual([]);
    expect(section.settings).toMatchObject({ title: "Nichts mehr verpassen", cta: "Anmelden" });
    const [cut] = resolveTemplate([
      { id: "n", type: "newsletter", settings: { text: "x".repeat(400), background: "blau" } },
    ])!;
    expect(String(cut!.settings.text).length).toBeLessThanOrEqual(300);
    expect(cut!.settings.background).toBeNull();
  });
});
