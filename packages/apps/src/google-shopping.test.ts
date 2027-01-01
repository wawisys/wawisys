import { describe, expect, it } from "vitest";
import type { FeedProduct, FeedVariant } from "@wawisys/db";
import { buildGoogleFeed, googleFeedXml, xmlText } from "./google-shopping";

const ctx = {
  shopOrigin: "https://studioluy.de",
  mediaOrigin: "https://studioluy.de",
  shopName: "Studio Luy",
};

function variant(overrides: Partial<FeedVariant> = {}): FeedVariant {
  return {
    id: "v1",
    sku: "NOA-1",
    ean: "4006381333931",
    optionValues: {},
    priceGross: 3900,
    stock: 4,
    weight: null,
    contentAmount: null,
    contentUnit: null,
    ...overrides,
  };
}

function product(overrides: Partial<FeedProduct> = {}): FeedProduct {
  return {
    id: "p1",
    slug: "noa-tischset",
    title: "NOA Tischset",
    description: "**Handgemacht** aus Filz, <b>waschbar</b>.",
    brand: "Filzwerk",
    category: "Tischsets",
    delivery: "ship",
    membersOnly: false,
    subscriptionOnly: false,
    box: false,
    variants: [variant()],
    images: [{ basePath: "t/p1/a", widths: [320, 640, 1280, 1920], variantId: null }],
    ...overrides,
  };
}

describe("Google-Shopping-Feed", () => {
  it("befristeter Rabatt (Sprint M19): sale_price mit Zeitraum, price bleibt der normale", () => {
    const [item] = buildGoogleFeed(
      [
        product({
          variants: [
            variant({
              sale: {
                price: 3120,
                startsAt: "2027-01-02T08:00:00+01:00",
                endsAt: "2027-01-16T00:00:00+01:00",
              },
            }),
          ],
        }),
      ],
      ctx,
    ).items;
    expect(item).toMatchObject({
      price: "39.00 EUR",
      sale_price: "31.20 EUR",
      sale_price_effective_date: "2027-01-02T07:00Z/2027-01-15T23:00Z",
    });
    // Kein Rabatt oder kein niedrigerer Preis: kein sale_price
    expect(buildGoogleFeed([product()], ctx).items[0]).not.toHaveProperty("sale_price");
  });

  it("einfacher Artikel: Pflichtangaben, GTIN, Marke, ohne Versandkosten", () => {
    const [item] = buildGoogleFeed([product()], ctx).items;
    expect(item).toEqual({
      id: "NOA-1",
      title: "NOA Tischset",
      description: "Handgemacht aus Filz, waschbar .",
      link: "https://studioluy.de/produkt/noa-tischset",
      image_link: "https://studioluy.de/media/t/p1/a-1280.webp",
      availability: "in_stock",
      price: "39.00 EUR",
      condition: "new",
      brand: "Filzwerk",
      gtin: "4006381333931",
      product_type: "Tischsets",
    });
    expect(item).not.toHaveProperty("shipping");
  });

  it("ohne gültige EAN: identifier_exists no; ohne Marke gezählt, keine Ersatzmarke", () => {
    const feed = buildGoogleFeed(
      [product({ brand: "", variants: [variant({ ean: "4006381333932" })] })],
      ctx,
    );
    expect(feed.items[0]).toMatchObject({ identifier_exists: "no" });
    expect(feed.items[0]).not.toHaveProperty("gtin");
    expect(feed.items[0]).not.toHaveProperty("brand");
    expect(feed.withoutBrand).toBe(1);
  });

  it("Varianten: gemeinsame item_group_id, eigener Link, Farbe und Größe, eigenes Bild zuerst", () => {
    const feed = buildGoogleFeed(
      [
        product({
          variants: [
            variant({
              id: "a",
              sku: "S/ROT M",
              optionValues: { Farbe: "Rot", Größe: "M" },
              stock: 0,
            }),
            variant({ id: "b", sku: "S-BLAU", optionValues: { Farbe: "Blau", Stoff: "Wolle" } }),
          ],
          images: [
            { basePath: "x/allg", widths: [640], variantId: null },
            { basePath: "x/blau", widths: [640], variantId: "b" },
          ],
        }),
      ],
      ctx,
    );
    const [rot, blau] = feed.items;
    expect(rot).toMatchObject({
      title: "NOA Tischset – Rot / M",
      link: "https://studioluy.de/produkt/noa-tischset?variante=S%2FROT%20M",
      item_group_id: "p1",
      color: "Rot",
      size: "M",
      availability: "out_of_stock",
    });
    expect(blau).toMatchObject({
      color: "Blau",
      image_link: "https://studioluy.de/media/x/blau-640.webp",
      additional_image_link: ["https://studioluy.de/media/x/allg-640.webp"],
    });
    expect(blau).not.toHaveProperty("material");
  });

  it("Grundpreis und Versandgewicht in Googles Einheiten", () => {
    const [kaffee, wein, stoff] = buildGoogleFeed(
      [
        product({ variants: [variant({ contentAmount: 250000, contentUnit: "g", weight: 280 })] }),
        product({
          id: "p2",
          variants: [variant({ sku: "W", contentAmount: 750, contentUnit: "l" })],
        }),
        product({
          id: "p3",
          variants: [variant({ sku: "S", contentAmount: 2500, contentUnit: "m2" })],
        }),
      ],
      ctx,
    ).items;
    expect(kaffee).toMatchObject({
      unit_pricing_measure: "250 g",
      unit_pricing_base_measure: "1 kg",
      shipping_weight: "280 g",
    });
    expect(wein).toMatchObject({
      unit_pricing_measure: "0.75 l",
      unit_pricing_base_measure: "1 l",
    });
    expect(stoff).toMatchObject({
      unit_pricing_measure: "2.5 sqm",
      unit_pricing_base_measure: "1 sqm",
    });
  });

  it("schließt Mitglieder-, Abo- und Box-Artikel aus, überspringt ohne Bild oder Preis", () => {
    const feed = buildGoogleFeed(
      [
        product({ title: "M", membersOnly: true }),
        product({ title: "A", subscriptionOnly: true }),
        product({ title: "B", box: true }),
        product({ title: "Ohne Bild", images: [] }),
        product({ title: "Gratis", variants: [variant({ priceGross: 0 })] }),
        product({ title: "Download", delivery: "none", variants: [variant({ stock: 0 })] }),
      ],
      ctx,
    );
    expect(feed.excluded.map((e) => e.reason)).toEqual([
      "Nur für Mitglieder",
      "Nur im Abo erhältlich",
      "Abo-Box",
    ]);
    expect(feed.skipped.map((e) => e.reason)).toEqual(["Kein Bild", "Preis 0 €"]);
    expect(feed.items.map((i) => i.availability)).toEqual(["in_stock"]);
  });

  it("XML: RSS 2.0 mit g-Namensraum, maskiert Sonderzeichen und Steuerzeichen", () => {
    const xml = googleFeedXml(
      buildGoogleFeed([product({ title: 'Tee & "Kekse" <Set>\u0007' })], ctx).items,
      ctx,
    );
    expect(
      xml.startsWith(
        '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
      ),
    ).toBe(true);
    expect(xml).toContain("<g:title>Tee &amp; &quot;Kekse&quot; &lt;Set&gt;</g:title>");
    expect(xml).toContain("<g:price>39.00 EUR</g:price>");
    expect(xml).toContain("<title>Studio Luy</title>");
    expect(xml.trimEnd().endsWith("</channel>\n</rss>")).toBe(true);
    expect(xmlText("a\u0000b")).toBe("ab");
  });
});
