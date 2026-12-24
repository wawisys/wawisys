import { describe, expect, it } from "vitest";
import type { FeedReview } from "./queries/review-api.js";
import { buildReviewFeed, isGtin, xmlText } from "./review-feed.js";

const ctx = {
  shopOrigin: "https://beispiel.de",
  mediaOrigin: "https://beispiel.de",
  shopName: "Tee & Co",
};

const review = (over: Partial<FeedReview> = {}): FeedReview => ({
  id: "11111111-1111-4111-8111-111111111111",
  rating: 5,
  title: "Sehr <gut>",
  body: "Schmeckt & duftet.",
  name: "Anna M.",
  anonymized: false,
  verified: true,
  incentivized: false,
  source: "request",
  publishedAt: new Date("2026-12-01T10:00:00Z"),
  photos: [],
  product: {
    id: "p1",
    title: "Grüner Tee",
    slug: "gruener-tee",
    skus: ["TEE-1", "TEE-2"],
    eans: ["4006381333931", "123"],
  },
  ...over,
});

describe("Google-Feed für Produktbewertungen (R5)", () => {
  it("baut Schema 2.5 in der Reihenfolge des XSD und maskiert Text", () => {
    const xml = buildReviewFeed([review()], ctx);
    expect(xml).toContain("product/2.5/product_reviews.xsd");
    expect(xml).toContain("<version>2.5</version>");
    expect(xml).toContain("<publisher><name>Tee &amp; Co</name></publisher>");
    expect(xml).toContain("<title>Sehr &lt;gut&gt;</title>");
    expect(xml).toContain("<content>Schmeckt &amp; duftet.</content>");
    expect(xml).toContain(
      '<review_url type="group">https://beispiel.de/produkt/gruener-tee#bewertungen</review_url>',
    );
    expect(xml).toContain('<overall min="1" max="5">5</overall>');
    // Ungültige EAN fällt weg, SKUs bleiben
    expect(xml).toContain(
      "<product_ids><gtins><gtin>4006381333931</gtin></gtins><skus><sku>TEE-1</sku><sku>TEE-2</sku></skus></product_ids>",
    );
    expect(xml).toContain("<collection_method>post_fulfillment</collection_method>");
    const order = [
      "review_id",
      "reviewer",
      "review_language",
      "review_timestamp",
      "title",
      "content",
      "review_url",
      "ratings",
      "products",
      "is_spam",
      "is_verified_purchase",
      "is_incentivized_review",
      "collection_method",
    ].map((t) => xml.indexOf(`<${t}`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("kennzeichnet Dankeschön-Bewertungen, anonymisierte Namen und Fotos", () => {
    const xml = buildReviewFeed(
      [
        review({
          incentivized: true,
          anonymized: true,
          source: "import",
          body: "",
          title: "",
          photos: [{ basePath: "t/r/a", widths: [400, 800, 2000] }],
        }),
      ],
      ctx,
    );
    expect(xml).toContain("<is_incentivized_review>true</is_incentivized_review>");
    expect(xml).toContain('<name is_anonymous="true">Anonym</name>');
    expect(xml).toContain("<content>5 von 5 Sternen</content>");
    expect(xml).not.toContain("<title>");
    expect(xml).not.toContain("collection_method");
    expect(xml).toContain("<url>https://beispiel.de/media/t/r/a-800.webp</url>");
  });

  it("leerer Feed bleibt gültig, Steuerzeichen fliegen raus", () => {
    expect(buildReviewFeed([], ctx)).not.toContain("<reviews>");
    expect(xmlText('a\u0001b"c')).toBe("ab&quot;c");
    expect(xmlText("Super 😊\nDanke")).toBe("Super 😊\nDanke");
    expect(isGtin("4006381333931")).toBe(true);
    expect(isGtin("4006381333932")).toBe(false);
  });
});
