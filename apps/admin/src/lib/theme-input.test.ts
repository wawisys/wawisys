/* eslint-disable no-restricted-syntax -- Farbwerte sind hier Testdaten, kein Styling */
import { describe, expect, it } from "vitest";
import { CUSTOM_FONT, DEFAULT_THEME, resolveTheme } from "@wawisys/db/theme";
import { isWoff2, fontName } from "./custom-font";
import { applyThemeInput } from "./theme-input";

describe("Theme v3: Eingaben", () => {
  it("ändert nur die angegebenen Werte, auch innerhalb der Gruppen", () => {
    const base = resolveTheme({
      advanced: { button: { style: "kontur", shadow: true }, colors: { text: "#222222" } },
    });
    const result = applyThemeInput(base, { advanced: { button: { uppercase: true } } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.theme.advanced.button).toEqual({
      style: "kontur",
      shadow: true,
      uppercase: true,
    });
    expect(result.theme.advanced.colors.text).toBe("#222222");
  });

  it("Farbe zurück auf Standard mit null", () => {
    const base = resolveTheme({ advanced: { colors: { text: "#222222" } } });
    const result = applyThemeInput(base, { advanced: { colors: { text: null } } });
    expect(result.ok && result.theme.advanced.colors.text).toBeNull();
  });

  it("lehnt Unbekanntes mit Feldnamen ab", () => {
    const result = applyThemeInput(DEFAULT_THEME, {
      advanced: { button: { style: "glitzer" }, spacingScale: 9 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors)).toEqual(
      expect.arrayContaining(["advanced.button.style", "advanced.spacingScale"]),
    );
  });

  it("„eigene“ Schrift nur, wenn eine hochgeladen ist", () => {
    const result = applyThemeInput(DEFAULT_THEME, { advanced: { headingFont: CUSTOM_FONT } });
    expect(result.ok).toBe(false);
  });
});

describe("Eigene Schrift", () => {
  it("nimmt nur WOFF2 an", () => {
    const woff2 = new Uint8Array(64);
    woff2.set([0x77, 0x4f, 0x46, 0x32]); // „wOF2“
    expect(isWoff2(woff2)).toBe(true);
    const ttf = new Uint8Array(64);
    ttf.set([0x00, 0x01, 0x00, 0x00]);
    expect(isWoff2(ttf)).toBe(false);
    expect(isWoff2(new TextEncoder().encode("<svg onload=alert(1)>"))).toBe(false);
  });

  it("macht einen lesbaren Namen aus dem Dateinamen", () => {
    expect(fontName("Brand-Sans_Bold.woff2")).toBe("Brand Sans Bold");
    expect(fontName("../<script>.woff2")).toBe("script");
    expect(fontName(".woff2")).toBe("Eigene Schrift");
  });
});

describe("Zusatz-CSS im Schema (G6)", () => {
  it("speichert geprüftes CSS kanonisch", () => {
    const result = applyThemeInput(DEFAULT_THEME, {
      advanced: { customCss: "[data-wws=logo] {  color : #123456 ; }" },
    });
    expect(result.ok && result.theme.advanced.customCss).toBe('[data-wws="logo"]{color:#123456}');
  });

  it("lehnt Verbotenes mit Grund am Feld ab", () => {
    const result = applyThemeInput(DEFAULT_THEME, {
      advanced: { customCss: '[data-wws="banner"] { display: none }' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors["advanced.customCss"]).toContain("„display“ ist nicht erlaubt");
  });
});
