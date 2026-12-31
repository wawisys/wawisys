import { describe, expect, it } from "vitest";
import {
  combinations,
  expiryLabel,
  formatContent,
  formatPrice,
  formatPriceInput,
  isValidEan,
  normalizeOptions,
  formatUnitPrice,
  parsePrice,
  parseVariantContent,
  suggestSku,
  variantLabel,
  type VariantContent,
} from "./catalog-rules.js";

describe("parsePrice", () => {
  it.each([
    ["19,99", 1999],
    ["19.99", 1999],
    ["19", 1900],
    ["19,9", 1990],
    ["1.299,00", 129900],
    ["1.299", 129900],
    ["0,05", 5],
    [" 24,90 € ", 2490],
  ])("%s → %i Cent", (input, cents) => {
    expect(parsePrice(input)).toBe(cents);
  });

  it.each(["", "abc", "19,999", "-5", "1,2,3", "19.9.9"])("%s ist ungültig", (input) => {
    expect(parsePrice(input)).toBeNull();
  });
});

describe("formatPrice", () => {
  it("formatiert deutsch", () => {
    expect(formatPrice(129900).replace(/\s/g, " ")).toBe("1.299,00 €");
    expect(formatPriceInput(129900)).toBe("1299,00");
    expect(parsePrice(formatPriceInput(129900))).toBe(129900);
  });
});

describe("isValidEan", () => {
  it("prüft die Prüfziffer", () => {
    expect(isValidEan("4006381333931")).toBe(true); // EAN-13
    expect(isValidEan("4006381333932")).toBe(false);
    expect(isValidEan("96385074")).toBe(true); // EAN-8
    expect(isValidEan("036000291452")).toBe(true); // UPC-A
    expect(isValidEan("12345")).toBe(false);
  });
});

describe("Varianten", () => {
  const options = normalizeOptions([
    { name: " Größe ", values: ["S", "M", "M", " "] },
    { name: "Farbe", values: ["Blau", "Rot"] },
    { name: "", values: ["x"] },
    { name: "Leer", values: [] },
  ]);

  it("normalisiert Optionen", () => {
    expect(options).toEqual([
      { name: "Größe", values: ["S", "M"] },
      { name: "Farbe", values: ["Blau", "Rot"] },
    ]);
  });

  it("bildet alle Kombinationen", () => {
    const combos = combinations(options);
    expect(combos).toHaveLength(4);
    expect(combos.map((c) => variantLabel(c, options))).toEqual([
      "S / Blau",
      "S / Rot",
      "M / Blau",
      "M / Rot",
    ]);
    expect(combinations([])).toEqual([{}]);
  });

  it("schlägt SKUs vor", () => {
    expect(suggestSku("Merino-Shirt", { Größe: "M", Farbe: "Grün" }, options)).toBe(
      "MERINO-SHIRT-M-GRUEN",
    );
  });
});

describe("Grundpreis (KI Automat Sprint 1)", () => {
  it("liest Inhalt mit Einheit", () => {
    expect(parseVariantContent("250 g")).toEqual({ amount: 250_000, unit: "g" });
    expect(parseVariantContent("0,75 l")).toEqual({ amount: 750, unit: "l" });
    expect(parseVariantContent("1.5kg")).toEqual({ amount: 1500, unit: "kg" });
    expect(parseVariantContent("2 m²")).toEqual({ amount: 2000, unit: "m2" });
    expect(parseVariantContent("500 Gramm")).toEqual({ amount: 500_000, unit: "g" });
    expect(parseVariantContent("")).toBeNull();
    for (const bad of ["g", "250", "250 stk", "0 g", "-5 g", "1,2345 kg"])
      expect(parseVariantContent(bad)).toBe("invalid");
  });

  it("rechnet den Preis je kg, l, m, m²", () => {
    const at = (price: number, text: string) =>
      formatUnitPrice(price, parseVariantContent(text) as VariantContent)?.replace(/\u00a0/g, " ");
    expect(at(299, "200 g")).toBe("14,95 € / 1 kg");
    expect(at(899, "0,75 l")).toBe("11,99 € / 1 l");
    expect(at(1250, "1 kg")).toBe("12,50 € / 1 kg");
    expect(at(450, "330 ml")).toBe("13,64 € / 1 l");
    expect(at(2000, "2,5 m")).toBe("8,00 € / 1 m");
    expect(formatUnitPrice(299, null)).toBeNull();
    expect(formatContent({ amount: 750, unit: "l" })).toBe("0,75 l");
    expect(formatContent({ amount: 250_000, unit: "g" })).toBe("250 g");
  });

  it("nennt die Art des Datums wie auf der Packung", () => {
    expect(expiryLabel("best_before")).toBe("Mindestens haltbar bis");
    expect(expiryLabel("use_by")).toBe("Zu verbrauchen bis");
  });
});

describe("Galerie aus Bildern und Videos (Q10)", () => {
  it("sortiert nach Position, das Titelbild bleibt ein Bild", async () => {
    const { mergeGallery } = await import("./catalog-rules.js");
    const ids = (g: { item: { id: string } }[]) => g.map((e) => e.item.id);
    const images = [
      { id: "b1", position: 2 },
      { id: "b2", position: 4 },
    ];
    expect(
      ids(
        mergeGallery(images, [
          { id: "v1", position: 0 },
          { id: "v2", position: 3 },
        ]),
      ),
    ).toEqual(["b1", "v1", "v2", "b2"]);
    expect(ids(mergeGallery([], [{ id: "v1", position: 0 }]))).toEqual(["v1"]);
    // Gleiche Position (alte Daten): Bild zuerst
    expect(ids(mergeGallery([{ id: "b", position: 1 }], [{ id: "v", position: 1 }]))).toEqual([
      "b",
      "v",
    ]);
  });
});
