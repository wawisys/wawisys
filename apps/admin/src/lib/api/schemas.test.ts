import { describe, expect, it } from "vitest";
import {
  groupPricesSchema,
  productUpsertSchema,
  stockMovementSchema,
  toImportGroup,
} from "./schemas";

describe("API-Schemas", () => {
  it("baut aus dem Body eine Import-Gruppe mit Optionen", () => {
    const body = productUpsertSchema.parse({
      title: "Shirt",
      variants: [
        { sku: "S1", price_gross: 1990, option_values: { Größe: "S", Farbe: "Blau" }, stock: 3 },
        { sku: "M1", option_values: { Größe: "M", Farbe: "Blau" } },
      ],
    });
    const group = toImportGroup(body);
    expect(group.options).toEqual([
      { name: "Größe", values: ["S", "M"] },
      { name: "Farbe", values: ["Blau"] },
    ]);
    expect(group.variants.map((v) => [v.sku, v.priceGross, v.stock])).toEqual([
      ["S1", 1990, 3],
      ["M1", null, null],
    ]);
  });

  it("übernimmt Marke und SEO-Felder; ohne Angabe bleiben sie unverändert", () => {
    const variants = [{ sku: "S1" }];
    const group = toImportGroup(
      productUpsertSchema.parse({
        brand: " Filzwerk ",
        seo_title: "",
        seo_keyword: "akku",
        variants,
      }),
    );
    expect(group).toMatchObject({ brand: "Filzwerk", seoTitle: "", seoKeyword: "akku" });
    expect(group.seoDescription).toBeUndefined();
    expect(productUpsertSchema.safeParse({ seo_title: "x".repeat(121), variants }).success).toBe(
      false,
    );
  });

  it("übernimmt Herstellernummern ohne Doppelte; ohne Angabe unverändert", () => {
    const variants = [{ sku: "S1" }];
    const group = toImportGroup(
      productUpsertSchema.parse({
        part_numbers: ["577 86 46-03", " 577 86 46-03 "],
        fits_models: [],
        variants,
      }),
    );
    expect(group).toMatchObject({ partNumbers: ["577 86 46-03"], fitsModels: [] });
    expect(group.searchKeywords).toBeUndefined();
    expect(
      productUpsertSchema.safeParse({ part_numbers: ["x".repeat(61)], variants }).success,
    ).toBe(false);
  });

  it("nimmt häufige Fragen an; ohne Angabe unverändert, halbe Paare nicht", () => {
    const variants = [{ sku: "S1" }];
    const faq = [{ q: "Passt der Akku?", a: "Ja, für das Modell 310." }];
    expect(productUpsertSchema.parse({ faq, variants }).faq).toEqual(faq);
    expect(productUpsertSchema.parse({ faq: [], variants }).faq).toEqual([]);
    expect(productUpsertSchema.parse({ variants }).faq).toBeUndefined();
    expect(
      productUpsertSchema.safeParse({ faq: [{ q: "Nur Frage?", a: "" }], variants }).success,
    ).toBe(false);
    expect(productUpsertSchema.safeParse({ faq: Array(11).fill(faq[0]), variants }).success).toBe(
      false,
    );
  });

  it("nimmt Staffelpreise an; ohne Angabe unverändert, [] entfernt, keine doppelte Menge", () => {
    const group = toImportGroup(
      productUpsertSchema.parse({
        tiers: [{ min_quantity: 50, percent: 10 }],
        variants: [
          { sku: "A", option_values: { G: "S" }, tiers: [{ min_quantity: 10, price_gross: 850 }] },
          { sku: "B", option_values: { G: "M" }, tiers: [] },
          { sku: "C", option_values: { G: "L" } },
        ],
      }),
    );
    expect(group.tiers).toEqual([{ minQuantity: 50, percent: 10 }]);
    expect(group.variants.map((v) => v.tiers)).toEqual([
      [{ minQuantity: 10, priceGross: 850 }],
      [],
      undefined,
    ]);
    const ok = (tiers: unknown) =>
      productUpsertSchema.safeParse({ tiers, variants: [{ sku: "A" }] }).success;
    expect(ok([])).toBe(true);
    expect(ok([{ min_quantity: 1, percent: 5 }])).toBe(false);
    expect(ok([{ min_quantity: 5, percent: 91 }])).toBe(false);
    expect(
      ok([
        { min_quantity: 5, percent: 5 },
        { min_quantity: 5, percent: 6 },
      ]),
    ).toBe(false);
  });

  it("prüft EAN, Steuersatz und Preis als ganze Cent", () => {
    expect(productUpsertSchema.safeParse({ variants: [{ sku: "A", ean: "123" }] }).success).toBe(
      false,
    );
    expect(productUpsertSchema.safeParse({ variants: [{ sku: "A", tax_rate: 16 }] }).success).toBe(
      false,
    );
    expect(
      productUpsertSchema.safeParse({ variants: [{ sku: "A", price_gross: 19.99 }] }).success,
    ).toBe(false);
  });

  it("Buchungen: Vorzeichen passt zum Grund, SKU oder ID nötig", () => {
    expect(
      stockMovementSchema.safeParse({ sku: "A", quantity: 5, reason: "receipt" }).success,
    ).toBe(true);
    expect(
      stockMovementSchema.safeParse({ sku: "A", quantity: -5, reason: "receipt" }).success,
    ).toBe(false);
    expect(
      stockMovementSchema.safeParse({ sku: "A", quantity: 5, reason: "shrinkage" }).success,
    ).toBe(false);
    expect(stockMovementSchema.safeParse({ quantity: 5, reason: "receipt" }).success).toBe(false);
  });

  it("prüft die Preisliste einer Kundengruppe", () => {
    const check = (row: object) =>
      groupPricesSchema.safeParse({ prices: [{ sku: "S1", ...row }] }).success;
    expect(check({ price_gross: null, tiers: [] })).toBe(true);
    expect(
      check({
        tiers: [
          { min_quantity: 10, percent: 5 },
          { min_quantity: 10, price_gross: 850 },
        ],
      }),
    ).toBe(true);
    expect(check({ tiers: [{ min_quantity: 10, percent: 5, price_gross: 850 }] })).toBe(false);
    expect(check({ price_gross: 0 })).toBe(false);
    expect(groupPricesSchema.safeParse({ prices: [] }).success).toBe(false);
  });
});
