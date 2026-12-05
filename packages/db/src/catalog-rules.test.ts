import { describe, expect, it } from "vitest";
import {
  combinations,
  formatPrice,
  formatPriceInput,
  isValidEan,
  normalizeOptions,
  parsePrice,
  suggestSku,
  variantLabel,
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
