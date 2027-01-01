import { describe, expect, it } from "vitest";
import { productBrand, productOffers, productPartNumbers, summary } from "./product-seo";

const url = "https://demo.wawisys.com/produkt/tee";

describe("Produktdaten für Suchmaschinen", () => {
  it("nennt die Marke nur, wenn sie eingetragen ist", () => {
    expect(productBrand("Filzwerk")).toEqual({ brand: { "@type": "Brand", name: "Filzwerk" } });
    expect(productBrand("")).toEqual({});
  });

  it("nennt OE-Nummern als Eigenschaft, nicht als eigene Herstellernummer", () => {
    expect(productPartNumbers([])).toEqual({});
    const data = productPartNumbers(["577 86 46-03"]);
    expect(data).toEqual({
      additionalProperty: [
        { "@type": "PropertyValue", name: "OE-Vergleichsnummer", value: "577 86 46-03" },
      ],
    });
    expect(data).not.toHaveProperty("mpn");
  });

  it("gibt bei einer Variante ein Offer mit festem Preis aus", () => {
    expect(productOffers({ prices: [1990], inStock: true, url })).toEqual({
      "@type": "Offer",
      price: "19.90",
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      url,
    });
  });

  it("nennt beim befristeten Rabatt das Ende des Preises (Sprint M19)", () => {
    expect(
      productOffers({ prices: [1592], inStock: true, url, priceValidUntil: "2027-01-15" }),
    ).toMatchObject({ price: "15.92", priceValidUntil: "2027-01-15" });
    expect(productOffers({ prices: [1990], inStock: true, url })).not.toHaveProperty(
      "priceValidUntil",
    );
  });

  it("gibt bei mehreren Varianten die Preisspanne aus", () => {
    expect(productOffers({ prices: [2500, 1990, 3000], inStock: false, url })).toEqual({
      "@type": "AggregateOffer",
      lowPrice: "19.90",
      highPrice: "30.00",
      offerCount: 3,
      priceCurrency: "EUR",
      availability: "https://schema.org/OutOfStock",
      url,
    });
  });

  it("kürzt die Beschreibung auf 160 Zeichen", () => {
    expect(summary("Eins\n zwei")).toBe("Eins zwei");
    expect(summary("a".repeat(200))).toHaveLength(158);
  });
});
