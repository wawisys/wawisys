import { describe, expect, it } from "vitest";
import {
  autoDescription,
  checkSeo,
  cleanFaq,
  keywordIn,
  keywordInUrl,
  countWords,
  descriptionWidthPx,
  effectiveDescription,
  effectiveTitle,
  groupFindings,
  type SeoEntry,
  titleWidthPx,
} from "./seo-rules.js";

const FAQ = Array.from({ length: 3 }, (_, i) => ({
  q: `Frage ${i + 1} zum Salz?`,
  a: "Eine vollständige Antwort mit genug Inhalt, damit sie zitiert werden kann.",
}));

const entry = (patch: Partial<SeoEntry>): SeoEntry => ({
  kind: "product",
  id: "p1",
  name: "Bergkernsalz grob aus dem Salzbergwerk",
  path: "/produkt/bergkernsalz",
  seoTitle: "",
  seoDescription: "",
  seoKeyword: "",
  faq: [],
  text: null,
  autoDescription:
    "Grobes Bergkernsalz aus dem Salzbergwerk, naturbelassen und ohne Zusätze – ideal für die Salzmühle.",
  words: 150,
  imagesWithoutAlt: 0,
  longAlts: 0,
  noindex: null,
  ...patch,
});

const home = entry({
  kind: "home",
  id: "shop",
  name: "Willkommen",
  path: "/",
  autoDescription:
    "Salze aus aller Welt: Bergkernsalz, Kräutersalz und Steinsalz direkt vom Händler, schnell geliefert.",
  words: null,
});

describe("Titel und Beschreibung wie im Shop", () => {
  it("eigener Titel so, wie er ist; sonst Name · Shop; Startseite = Shop", () => {
    expect(effectiveTitle(entry({ seoTitle: "Bergkernsalz kaufen" }), "Salzladen")).toBe(
      "Bergkernsalz kaufen",
    );
    expect(effectiveTitle(entry({ name: "Salz" }), "Salzladen")).toBe("Salz · Salzladen");
    expect(effectiveTitle(home, "Salzladen")).toBe("Salzladen");
  });

  it("Beschreibung: eigene, automatisch, geerbt", () => {
    expect(effectiveDescription(entry({ seoDescription: "Eigen" }), "Start").source).toBe("own");
    expect(effectiveDescription(entry({}), "Start").source).toBe("auto");
    expect(effectiveDescription(entry({ autoDescription: "" }), "Start")).toEqual({
      text: "Start",
      source: "home",
    });
    expect(effectiveDescription(entry({ autoDescription: "" }), "").source).toBe("none");
  });

  it("Pixelbreite: breite Buchstaben zählen mehr", () => {
    expect(titleWidthPx("MMMM")).toBeGreaterThan(titleWidthPx("iiii") * 3);
    expect(descriptionWidthPx("a".repeat(100))).toBe(742);
  });

  it("Wörter und Kurzfassung ohne Markdown und HTML", () => {
    expect(countWords("## Über uns\n\n<p>Wir **lieben** Salz</p> ![Bild](/a.webp) – 100 %")).toBe(
      6,
    );
    expect(autoDescription("a ".repeat(200)).length).toBe(158);
  });
});

describe("Prüfung", () => {
  const checks = (entries: SeoEntry[]) =>
    checkSeo(entries, "Salzladen").map((f) => `${f.entry} ${f.check}`);

  it("saubere Seite ohne Befund", () => {
    expect(
      checks([home, entry({ seoKeyword: "Bergkernsalz", text: "Bergkernsalz grob", faq: FAQ })]),
    ).toEqual(["home:shop titleShort", "home:shop faqMissing", "home:shop keywordMissing"]);
  });

  it("Titel zu lang, zu kurz, gleich Überschrift", () => {
    expect(checks([entry({ seoTitle: "W".repeat(40) })])).toContain("product:p1 titleLong");
    expect(checks([entry({ seoTitle: "Salz" })])).toContain("product:p1 titleShort");
    expect(checks([entry({ seoTitle: "Bergkernsalz grob aus dem Salzbergwerk" })])).toContain(
      "product:p1 titleIsH1",
    );
  });

  it("fehlende Beschreibung geerbt von der Startseite bzw. ganz fehlend", () => {
    expect(checks([home, entry({ kind: "category", autoDescription: "", words: null })])).toContain(
      "category:p1 descriptionInherited",
    );
    expect(checks([entry({ autoDescription: "" })])).toContain("product:p1 descriptionMissing");
    expect(checks([entry({ seoDescription: "Kurz." })])).toContain("product:p1 descriptionShort");
    expect(checks([entry({ seoDescription: "W".repeat(120) })])).toContain(
      "product:p1 descriptionLong",
    );
  });

  it("doppelte Titel und Beschreibungen an allen beteiligten Seiten", () => {
    const found = checks([entry({ id: "a" }), entry({ id: "b" })]);
    expect(found).toEqual(
      expect.arrayContaining([
        "product:a titleDuplicate",
        "product:b titleDuplicate",
        "product:a descriptionDuplicate",
        "product:b descriptionDuplicate",
      ]),
    );
  });

  it("wenig Text, Alt-Texte, Adresse", () => {
    const found = checks([
      entry({ words: 40, imagesWithoutAlt: 2, longAlts: 1, path: "/produkt/Berg_Salz" }),
      entry({ id: "p2", kind: "page", name: "Über uns", words: 200, path: "/ueber-uns" }),
    ]);
    expect(found).toEqual(
      expect.arrayContaining([
        "product:p1 thinContent",
        "product:p1 imageAlt",
        "product:p1 altLong",
        "product:p1 urlChars",
        "page:p2 thinContent",
      ]),
    );
  });

  it("Seiten ohne Suchmaschinen: nur dieser Hinweis", () => {
    expect(checks([entry({ noindex: "nur für Mitglieder", words: 1 })])).toEqual([
      "product:p1 noindex",
    ]);
  });

  it("Gruppen: Fehler vor Warnungen vor Hinweisen", () => {
    const groups = groupFindings(
      checkSeo(
        [entry({ autoDescription: "", seoTitle: "Bergkernsalz grob aus dem Salzbergwerk" })],
        "S",
      ),
    ).map(([check]) => check);
    expect(groups.indexOf("descriptionMissing")).toBeLessThan(groups.indexOf("titleIsH1"));
  });
});

describe("Hauptkeyword", () => {
  const checks = (entries: SeoEntry[]) =>
    checkSeo(entries, "Salzladen").map((f) => `${f.entry} ${f.check}`);

  it("findet das Keyword auch mit Bindestrich, anderer Reihenfolge und in der Adresse", () => {
    expect(keywordIn("Mähroboter-Akku tauschen", "mähroboter akku")).toBe(true);
    expect(keywordIn("Akku für den Mähroboter", "Mähroboter Akku")).toBe(true);
    expect(keywordIn("Akku tauschen", "Mähroboter Akku")).toBe(false);
    expect(keywordInUrl("/maehroboter-akku-tauschen", "Mähroboter Akku")).toBe(true);
    expect(keywordInUrl("/akku", "Mähroboter Akku")).toBe(false);
  });

  it("meldet, wo das Keyword fehlt", () => {
    const found = checks([
      entry({
        seoKeyword: "Steinsalz",
        seoTitle: "Bergkernsalz kaufen im Salzladen",
        text: "Grobes Salz aus dem Berg.",
      }),
    ]);
    expect(found).toEqual(
      expect.arrayContaining([
        "product:p1 keywordNotInTitle",
        "product:p1 keywordNotInDescription",
        "product:p1 keywordNotInH1",
        "product:p1 keywordNotInUrl",
        "product:p1 keywordNotInText",
      ]),
    );
  });

  it("kein Befund, wenn es überall steht; doppelt vergeben an beiden Seiten", () => {
    const ok = entry({ seoKeyword: "Bergkernsalz", text: "Unser Bergkernsalz." });
    expect(checks([ok]).filter((c) => c.includes("keyword"))).toEqual([]);
    const found = checks([
      ok,
      entry({ id: "p2", seoKeyword: "bergkernsalz", path: "/produkt/bergkernsalz-fein" }),
    ]);
    expect(found).toEqual(
      expect.arrayContaining(["product:p1 keywordDuplicate", "product:p2 keywordDuplicate"]),
    );
  });
});

describe("GEO: häufige Fragen", () => {
  const codes = (e: SeoEntry) => checkSeo([e], "Salzladen").map((f) => f.check);
  const good = {
    q: "Wie lange hält das Salz?",
    a: "Bergkernsalz ist unbegrenzt haltbar, wenn es trocken und verschlossen gelagert wird.",
  };

  it("meldet fehlende und zu wenige Fragen", () => {
    expect(codes(entry({}))).toContain("faqMissing");
    const two = codes(entry({ faq: [good, good] }));
    expect(two).toContain("faqFew");
    expect(two).not.toContain("faqMissing");
    expect(codes(entry({ faq: [good, good, good] }))).not.toContain("faqFew");
  });

  it("prüft Länge der Antwort und Fragezeichen", () => {
    const found = codes(
      entry({
        faq: [{ q: "Versand", a: "Ja." }, { q: "Wie schwer?", a: "x".repeat(900) }, good],
      }),
    );
    expect(found).toEqual(
      expect.arrayContaining(["faqAnswerShort", "faqAnswerLong", "faqNoQuestion"]),
    );
  });

  it("räumt Eingaben auf", () => {
    expect(cleanFaq(null)).toEqual([]);
    expect(
      cleanFaq([
        { q: "  Wie  lange? ", a: " Lange. " },
        { q: "", a: "x" },
        { q: "Leer?", a: "" },
        5,
      ]),
    ).toEqual([{ q: "Wie lange?", a: "Lange." }]);
    expect(cleanFaq(Array.from({ length: 20 }, () => good))).toHaveLength(10);
  });
});
