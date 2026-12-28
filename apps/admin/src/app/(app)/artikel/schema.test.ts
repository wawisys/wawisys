import { describe, expect, it } from "vitest";
import { parseProductPayload, type ProductPayload } from "./schema";

const base: ProductPayload = {
  title: "Merino-Shirt",
  description: "",
  categoryId: "",
  active: true,
  options: [{ name: "Größe", values: ["S", "M"] }],
  variants: [
    { optionValues: { Größe: "S" }, sku: "S-1", ean: "", price: "49,90", taxRate: 19 },
    { optionValues: { Größe: "M" }, sku: "M-1", ean: "4006381333931", price: "49.90", taxRate: 7 },
  ],
};

describe("parseProductPayload", () => {
  it("rechnet Preise in Cent und übernimmt Steuersätze", () => {
    const result = parseProductPayload(base, { smallBusiness: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.variants.map((v) => [v.priceGross, v.taxRate, v.ean])).toEqual([
      [4990, 19, null],
      [4990, 7, "4006381333931"],
    ]);
    expect(result.data.categoryId).toBeNull();
  });

  it("Adresse im Shop: leer, gültig, ungültig", () => {
    const slug = (value?: string) =>
      parseProductPayload({ ...base, slug: value }, { smallBusiness: false });
    expect(slug()).toMatchObject({ ok: true, data: { slug: null } });
    expect(slug("messer-sileno")).toMatchObject({ ok: true, data: { slug: "messer-sileno" } });
    expect(slug("Messer Sileno")).toMatchObject({
      ok: false,
      errors: { slug: expect.stringMatching(/a–z/) },
    });
  });

  it("Kleinunternehmer: Steuersatz immer 0", () => {
    const result = parseProductPayload(base, { smallBusiness: true });
    expect(result.ok && result.data.variants.every((v) => v.taxRate === 0)).toBe(true);
  });

  it("meldet Fehler je Feld", () => {
    const result = parseProductPayload(
      {
        ...base,
        variants: [
          { ...base.variants[0]!, price: "abc" },
          { ...base.variants[1]!, sku: "s-1", ean: "123" },
        ],
      },
      { smallBusiness: false },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors["variants.1.ean"]).toMatch(/EAN/);
  });

  it("findet doppelte SKUs und falsche Preise", () => {
    const result = parseProductPayload(
      { ...base, variants: [base.variants[0]!, { ...base.variants[1]!, sku: "s-1", price: "x" }] },
      { smallBusiness: false },
    );
    expect(!result.ok && result.errors).toMatchObject({
      "variants.1.sku": "Diese SKU kommt doppelt vor.",
      "variants.1.price": "Preis wie 19,99 eingeben.",
    });
  });

  it("erlaubt eine Teilmenge der Kombinationen, aber keine fremden oder doppelten", () => {
    expect(
      parseProductPayload({ ...base, variants: [base.variants[0]!] }, { smallBusiness: false }).ok,
    ).toBe(true);
    const foreign = parseProductPayload(
      { ...base, variants: [{ ...base.variants[0]!, optionValues: { Größe: "XL" } }] },
      { smallBusiness: false },
    );
    expect(!foreign.ok && foreign.errors.options).toMatch(/passen nicht/);
    const twice = parseProductPayload(
      { ...base, variants: [base.variants[0]!, { ...base.variants[0]!, sku: "S-2" }] },
      { smallBusiness: false },
    );
    expect(twice.ok).toBe(false);
  });

  it("Artikel ohne Optionen hat genau eine Variante", () => {
    const result = parseProductPayload(
      { ...base, options: [], variants: [{ ...base.variants[0]!, optionValues: {} }] },
      { smallBusiness: false },
    );
    expect(result.ok).toBe(true);
  });

  it("Gewicht: leer = Standard, sonst ganze Gramm", () => {
    const withWeight = (weight: string) =>
      parseProductPayload(
        { ...base, variants: base.variants.map((v, i) => ({ ...v, weight: i ? weight : "" })) },
        { smallBusiness: false },
      );
    const ok = withWeight("350");
    expect(ok.ok && ok.data.variants.map((v) => v.weight)).toEqual([null, 350]);
    const bad = withWeight("3,5");
    expect(!bad.ok && bad.errors["variants.1.weight"]).toMatch(/Gramm/);
  });
});
