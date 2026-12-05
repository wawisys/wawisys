/* eslint-disable no-restricted-syntax -- Farbwerte sind hier Testdaten, kein Styling */
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { mapTokens } from "./design-import";
import {
  fromShopwareConfig,
  readThemeExport,
  readZip,
  shopifyFont,
  ThemeExportError,
} from "./theme-export";

/** Kleines ZIP wie aus „Theme herunterladen“; `store` = ungepackt */
function zip(files: Record<string, string>, store = false): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = store ? raw : deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(store ? 0 : 8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const DAWN_SETTINGS = `/*
 * IMPORTANT: The contents of this file are auto-generated.
 */
{"current":{"type_header_font":"playfair_display_n7","type_body_font":"assistant_n4","buttons_radius":12,
"card_shadow_opacity":10,"logo":"shopify://shop_images/logo.png",
"color_schemes":{"scheme-1":{"settings":{"background":"#FFFCF5","text":"#1B1B1B","button":"#B04020","button_label":"#FFFFFF"}},
"scheme-2":{"settings":{"background":"#000000","text":"#FFFFFF","button":"#FFFFFF"}}}},"presets":{"Default":{}}}`;

describe("ZIP lesen", () => {
  it("findet einzelne Dateien, gepackt und ungepackt", () => {
    for (const store of [false, true]) {
      const files = readZip(zip({ "a.txt": "eins", "config/b.json": "{}" }, store), (n) =>
        n.endsWith(".json"),
      );
      expect([...files.keys()]).toEqual(["config/b.json"]);
      expect(files.get("config/b.json")!.toString()).toBe("{}");
    }
  });

  it("lehnt Nicht-ZIP ab", () => {
    expect(() => readZip(Buffer.from("hallo welt, kein zip hier"), () => true)).toThrow(
      ThemeExportError,
    );
  });
});

describe("Theme-Export", () => {
  it("Shopify Dawn (ZIP): erstes Farbschema, Schriften, Ecken, Schatten", () => {
    const design = readThemeExport(
      "dawn.zip",
      zip({ "layout/theme.liquid": "<html>", "config/settings_data.json": DAWN_SETTINGS }),
    );
    expect(design.source).toBe("Shopify-Theme");
    const mapped = mapTokens(design.tokens).input;
    expect(mapped.brandColor).toBe("#b04020");
    expect(mapped.advanced?.colors).toMatchObject({ background: "#fffcf5", text: "#1b1b1b" });
    expect(mapped.advanced?.headingFont).toBe("Playfair Display");
    expect(mapped.radius).toBe("weich");
    expect(mapped.advanced?.card).toEqual({ shadow: "leicht" });
    expect(design.notes.join(" ")).toMatch(/1 weitere Farbschemata/);
    expect(design.notes.join(" ")).toMatch(/Logo/);
  });

  it("älteres Shopify-Theme (Debut) mit Preset-Namen", () => {
    const design = readThemeExport(
      "settings_data.json",
      Buffer.from(
        JSON.stringify({
          current: "Default",
          presets: {
            Default: {
              color_button: "#3d4246",
              color_body_bg: "#ffffff",
              color_body_text: "#69727b",
              type_header_family: "work_sans_n6",
              type_base_family: "work_sans_n4",
            },
          },
        }),
      ),
    );
    const mapped = mapTokens(design.tokens).input;
    expect(mapped.brandColor).toBe("#3d4246");
    expect(mapped.advanced?.colors).toMatchObject({ text: "#69727b" });
  });

  it("WordPress theme.json (Twenty Twenty-Four): Verweise auf Palette und Schriften", () => {
    const json = {
      version: 3,
      settings: {
        color: {
          palette: [
            { slug: "base", color: "#f9f9f9" },
            { slug: "contrast", color: "#111111" },
            { slug: "accent-1", color: "#ffee58" },
            { slug: "accent-2", color: "#f6cfd3" },
          ],
        },
        typography: {
          fontFamilies: [
            { slug: "manrope", fontFamily: "Manrope, sans-serif" },
            { slug: "fira-code", fontFamily: '"Fira Code", monospace' },
          ],
        },
      },
      styles: {
        color: { background: "var:preset|color|base", text: "var(--wp--preset--color--contrast)" },
        typography: { fontFamily: "var:preset|font-family|manrope" },
        elements: {
          button: { color: { background: "var:preset|color|contrast" }, border: { radius: "0px" } },
          heading: { typography: { textTransform: "uppercase" } },
        },
      },
    };
    const design = readThemeExport("theme.json", Buffer.from(JSON.stringify(json)));
    expect(design.source).toMatch(/WordPress/);
    const mapped = mapTokens(design.tokens).input;
    expect(mapped.brandColor).toBe("#111111");
    expect(mapped.advanced?.colors).toMatchObject({ background: "#f9f9f9", text: "#111111" });
    expect(mapped.radius).toBe("eckig");
    expect(design.theme.advanced).toEqual({ headingUppercase: true });
    expect(design.notes.join(" ")).toMatch(/weitere Farben der Palette/);
  });

  it("Shopware 6: Theme-Konfiguration aus der API", () => {
    const design = fromShopwareConfig({
      "sw-color-brand-primary": { value: "#008490" },
      "sw-color-buy-button": { value: "#0b539b" },
      "sw-background-color": { value: "#fff" },
      "sw-text-color": { value: "#4a545b" },
      "sw-border-color": { value: "#798490" },
      "sw-font-family-base": { value: "'Inter', sans-serif" },
      "sw-font-family-headline": { value: "'Inter', sans-serif" },
      "sw-border-radius-default": { value: "3px" },
      "sw-logo-desktop": { value: "abc" },
    });
    const mapped = mapTokens(design.tokens).input;
    expect(mapped.brandColor).toBe("#0b539b");
    expect(mapped.advanced?.colors).toMatchObject({
      background: "#ffffff",
      text: "#4a545b",
      border: "#798490",
    });
    expect(mapped.advanced?.bodyFont).toBe("Inter");
    expect(mapped.radius).toBe("eckig");
  });

  it("W3C-Tokens gehen unverändert durch; Unbekanntes wird abgelehnt", () => {
    const tokens = { color: { primary: { $type: "color", $value: "#123456" } } };
    const design = readThemeExport("tokens.json", Buffer.from(JSON.stringify(tokens)));
    expect(mapTokens(design.tokens).input.brandColor).toBe("#123456");
    expect(() => readThemeExport("x.json", Buffer.from('{"foo":1}'))).toThrow(/kennen wir nicht/);
    expect(() => readThemeExport("x.zip", zip({ "readme.txt": "hallo" }))).toThrow(/settings_data/);
  });

  it("Shopify-Schriftnamen", () => {
    expect(shopifyFont("playfair_display_i7")).toBe("Playfair Display");
    expect(shopifyFont("assistant_n4")).toBe("Assistant");
    expect(shopifyFont(undefined)).toBeNull();
  });
});
