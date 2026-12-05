/* eslint-disable no-restricted-syntax -- Farbwerte sind hier Testdaten, kein Styling */
import { describe, expect, it } from "vitest";
import { flattenTokens, mapTokens, tokenColor } from "./design-import";

/** Typischer Export aus Figma (Tokens Studio / W3C) */
const FIGMA = {
  color: {
    primary: {
      $type: "color",
      "100": { $value: "#e6f2ec" },
      "500": { $value: "#2f6b4f" },
      "900": { $value: "#0e2a1d" },
    },
    background: { $type: "color", $value: "#FBF8F2" },
    surface: { $type: "color", $value: "#ffffff" },
    text: {
      $type: "color",
      default: { $value: "#2A2420" },
      muted: { $value: "#7a716a" },
    },
    border: { $type: "color", $value: "#e8e1d6ff" },
    decoration: { $type: "color", $value: "#ff00aa" },
  },
  font: {
    family: {
      heading: { $type: "fontFamily", $value: "Playfair Display" },
      body: { $type: "fontFamily", $value: ["Helvetica Neue", "Arial", "sans-serif"] },
    },
  },
  radius: { sm: { $type: "dimension", $value: "4px" }, md: { $value: "8px", $type: "dimension" } },
  shadow: { card: { $type: "shadow", $value: { x: 0, y: 2, blur: 4 } } },
  spacing: { sm: { $type: "dimension", $value: "8px" } },
};

describe("Token-Datei → Shop-Theme", () => {
  it("liest Gruppen und vererbte Typen", () => {
    const flat = flattenTokens(FIGMA);
    expect(flat.find((t) => t.path === "color.primary.500")).toMatchObject({ type: "color" });
    expect(flat.find((t) => t.path === "font.family.heading")?.value).toBe("Playfair Display");
  });

  it("Farben: #RGB, Transparenz, Großschreibung", () => {
    expect(tokenColor("#ABC")).toBe("#aabbcc");
    expect(tokenColor("#E8E1D6FF")).toBe("#e8e1d6");
    expect(tokenColor({ hex: "#112233" })).toBe("#112233");
    expect(tokenColor("rgb(1,2,3)")).toBeNull();
  });

  it("ordnet Rollen zu und nimmt aus Paletten die mittlere Stufe", () => {
    const { input, report } = mapTokens(FIGMA);
    expect(input.brandColor).toBe("#2f6b4f");
    expect(input.advanced?.colors).toMatchObject({
      background: "#fbf8f2",
      card: "#ffffff",
      text: "#2a2420",
      muted: "#7a716a",
      border: "#e8e1d6",
    });
    expect(input.advanced?.headingFont).toBe("Playfair Display");
    expect(input.radius).toBe("weich");
    expect(input.advanced?.card).toEqual({ shadow: "leicht" });
    // Helvetica gibt es nicht: ähnliche Grotesk, mit Hinweis auf eigene Schrift
    expect(input.advanced?.bodyFont).toBe("Inter");
    expect(report.adjusted.join(" ")).toContain("Helvetica Neue");
    expect(report.unsupported.join(" ")).toContain("weitere Farben");
    expect(report.unsupported.join(" ")).toContain("weitere Tokens");
  });

  it("leere oder fremde Dateien: Bericht statt Fehler", () => {
    expect(mapTokens({ hallo: "welt" }).report.unsupported[0]).toContain("Keine Tokens");
    expect(mapTokens(null).input).toEqual({});
  });
});
