import { describe, expect, it } from "vitest";
import {
  brandReadable,
  contrastRatio,
  CUSTOM_FONT,
  DEFAULT_ADVANCED,
  DEFAULT_THEME,
  effectiveTheme,
  ensureReadable,
  HERO_OVERLAY_MAX,
  resolveAdvanced,
  SPACING_SCALE,
  readableOn,
  resolveTheme,
  themeDiff,
  themeProblems,
} from "./theme.js";

describe("resolveTheme", () => {
  it("füllt Vorgaben und verwirft Ungültiges", () => {
    expect(resolveTheme({})).toEqual(DEFAULT_THEME);
    const t = resolveTheme({
      brandColor: "red",
      fontPair: "comic",
      usps: ["a", "", 3, "b", "c", "d"],
      heroTitle: "x".repeat(200),
    });
    expect(t.brandColor).toBe(DEFAULT_THEME.brandColor);
    expect(t.fontPair).toBe("modern");
    expect(t.usps).toEqual(["a", "b", "c"]);
    expect(t.heroTitle).toHaveLength(80);
  });

  it("übernimmt gültige Werte", () => {
    expect(resolveTheme({ brandColor: "#AA3311", fontPair: "klassisch" })).toMatchObject({
      brandColor: "#aa3311",
      fontPair: "klassisch",
    });
  });
});

describe("Kontrast", () => {
  it("rechnet nach WCAG", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(readableOn("#1f7a55")).toBe("#ffffff");
    expect(readableOn("#f3efe7")).toBe("#111418");
    expect(brandReadable("#1f7a55")).toBe(true);
    expect(brandReadable("#ffd400")).toBe(false);
  });
});

describe("Design-Modell v2 (Phase G)", () => {
  it("altes gespeichertes Design bekommt die neuen Vorgaben", () => {
    const old = resolveTheme({ brandColor: "#aa3311", fontPair: "klassisch", heroTitle: "Hallo" });
    expect(old).toMatchObject({
      brandColor: "#aa3311",
      homeLayout: "buehne",
      productLayout: "seite",
      radius: "weich",
      spacing: "normal",
      textBlock: { title: "", text: "" },
    });
    expect(old.sections.map((s) => s.id)).toEqual(["hero", "usps", "categories", "latest", "text"]);
  });

  it("Abschnitte: Reihenfolge übernommen, doppelte und unbekannte verworfen, fehlende hinten", () => {
    const t = resolveTheme({
      sections: [
        { id: "latest", visible: true },
        { id: "hero", visible: false },
        { id: "latest", visible: false },
        { id: "<script>", visible: true },
        "kaputt",
      ],
    });
    expect(t.sections).toEqual([
      { id: "latest", visible: true },
      { id: "hero", visible: false },
      { id: "usps", visible: true },
      { id: "categories", visible: true },
      { id: "text", visible: false },
    ]);
  });

  it("unbekannte Layouts, Ecken, Abstände fallen auf die Vorgabe", () => {
    expect(
      resolveTheme({ homeLayout: "x", productLayout: 3, radius: "spitz", spacing: null }),
    ).toMatchObject({
      homeLayout: "buehne",
      productLayout: "seite",
      radius: "weich",
      spacing: "normal",
    });
  });

  it("Kontrast: nennt Feld und Zahl, gute Farben ohne Befund", () => {
    expect(themeProblems(DEFAULT_THEME)).toEqual([]);
    const bad = themeProblems({ brandColor: "#ffd400", surfaceColor: "#f3efe7" });
    expect(bad[0]?.field).toBe("brandColor");
    expect(bad[0]?.message).toMatch(/1,\d : 1/);
    expect(themeProblems({ brandColor: "#1f7a55", surfaceColor: "#7b7b7b" })[0]?.field).toBe(
      "surfaceColor",
    );
  });
});

describe("themeDiff", () => {
  it("nennt geänderte Bereiche", () => {
    expect(themeDiff(DEFAULT_THEME, DEFAULT_THEME)).toEqual([]);
    expect(
      themeDiff(DEFAULT_THEME, { ...DEFAULT_THEME, brandColor: "#000000", radius: "rund" }),
    ).toEqual(["Hauptfarbe", "Ecken"]);
  });
});

describe("Theme v3 (Sprint G4)", () => {
  it("ohne Angaben neutral – das bisherige Template", () => {
    expect(resolveTheme({}).advanced).toEqual(DEFAULT_ADVANCED);
    expect(resolveTheme({ brandColor: "#123456" }).advanced).toEqual(DEFAULT_ADVANCED);
  });

  it("verwirft Unbekanntes und begrenzt Zahlen", () => {
    const a = resolveAdvanced({
      colors: { text: "#ABCDEF", background: "rot", unbekannt: "#000000" },
      headingFont: "Comic Sans",
      bodyFont: "Lora",
      typeScale: "riesig",
      button: { style: "kontur", shadow: "ja" },
      hero: { overlay: 95, height: "gross", align: "mitte" },
      spacingScale: 3,
    });
    expect(a.colors.text).toBe("#abcdef");
    expect(a.colors.background).toBeNull();
    expect(Object.keys(a.colors)).not.toContain("unbekannt");
    expect(a.headingFont).toBeNull();
    expect(a.bodyFont).toBe("Lora");
    expect(a.typeScale).toBe("normal");
    expect(a.button).toEqual({ style: "kontur", shadow: false, uppercase: false });
    expect(a.hero).toEqual({ height: "gross", overlay: HERO_OVERLAY_MAX, align: "mitte" });
    expect(a.spacingScale).toBe(SPACING_SCALE.max);
    expect(resolveAdvanced({ hero: { overlay: null } }).hero.overlay).toBeNull();
  });

  it("eigene Schrift nur mit gültigem Pfad im Speicher der Firma", () => {
    const path = "tenants/0f8e2a1c-1111-4222-8333-444455556666/fonts/ab12cd34ef56ab78.woff2";
    const ok = resolveAdvanced({ customFont: { name: "Marke", path }, headingFont: CUSTOM_FONT });
    expect(ok.customFont).toEqual({ name: "Marke", path });
    expect(ok.headingFont).toBe(CUSTOM_FONT);
    for (const bad of ["../../etc/passwd", "https://fremd.de/x.woff2", `${path}.svg`]) {
      const r = resolveAdvanced({ customFont: { name: "X", path: bad }, headingFont: CUSTOM_FONT });
      expect(r.customFont).toBeNull();
      // Ohne Schrift fällt die Wahl „eigene“ aufs Schriftpaar zurück
      expect(r.headingFont).toBeNull();
    }
  });

  it("Tarif Start zeigt die Grundeinstellungen, gespeichert bleibt alles", () => {
    const theme = resolveTheme({ advanced: { button: { style: "text" } } });
    expect(effectiveTheme(theme, true).advanced.button.style).toBe("text");
    expect(effectiveTheme(theme, false).advanced).toEqual(DEFAULT_ADVANCED);
    expect(theme.advanced.button.style).toBe("text");
  });

  it("prüft die Farben im Detail auf Lesbarkeit", () => {
    const base = { brandColor: "#1f7a55", surfaceColor: "#f3efe7" };
    expect(themeProblems({ ...base, advanced: DEFAULT_ADVANCED })).toEqual([]);
    const light = resolveAdvanced({ colors: { text: "#bbbbbb" } });
    expect(themeProblems({ ...base, advanced: light }).map((p) => p.field)).toContain(
      "advanced.colors.text",
    );
    // Dunkler Hintergrund: Standard-Textfarbe wird unlesbar, Hauptfarbe als Link auch
    const dark = resolveAdvanced({ colors: { background: "#111111" } });
    const fields = themeProblems({ ...base, advanced: dark }).map((p) => p.field);
    expect(fields).toContain("advanced.colors.text");
    expect(fields).toContain("advanced.colors.background");
    // Kopfzeile: Schrift wird automatisch hell oder dunkel; nur mittleres Grau geht mit keiner
    const header = resolveAdvanced({ colors: { header: "#555555" } });
    expect(themeProblems({ ...base, advanced: header })).toEqual([]);
    const grey = resolveAdvanced({ colors: { header: "#777777" } });
    expect(themeProblems({ ...base, advanced: grey })[0]?.message).toContain("4,4 : 1");
  });

  it("der Vergleich nennt die erweiterte Gestaltung", () => {
    const a = resolveTheme({});
    const b = resolveTheme({ advanced: { tileAspect: "quadrat" } });
    expect(themeDiff(a, b)).toEqual(["Erweiterte Gestaltung"]);
  });
});

describe("Lesbar machen bei der Übernahme (G5)", () => {
  it("dunkelt eine zu helle Hauptfarbe nur so weit wie nötig ab", () => {
    const theme = resolveTheme({ brandColor: "#7fd1a8" });
    expect(themeProblems(theme).length).toBeGreaterThan(0);
    const { theme: fixed, adjusted } = ensureReadable(theme);
    expect(themeProblems(fixed)).toEqual([]);
    expect(fixed.brandColor).not.toBe("#7fd1a8");
    expect(adjusted[0]).toContain("Hauptfarbe: #7fd1a8 →");
  });

  it("korrigiert zu helle Textfarben im Detail, lässt lesbare in Ruhe", () => {
    const theme = resolveTheme({ advanced: { colors: { text: "#aaaaaa", header: "#1d2a24" } } });
    const { theme: fixed, adjusted } = ensureReadable(theme);
    expect(themeProblems(fixed)).toEqual([]);
    expect(fixed.advanced.colors.header).toBe("#1d2a24");
    expect(adjusted).toHaveLength(1);
    expect(ensureReadable(resolveTheme({})).adjusted).toEqual([]);
  });
});
