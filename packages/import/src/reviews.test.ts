import { describe, expect, it } from "vitest";
import { detectReviewSource, missingReviewColumn, suggestReviewMapping } from "./review-fields.js";
import { buildReviews, parseReviewDate, parseReviewRating, parseReviewStatus } from "./reviews.js";

const JUDGEME = [
  "title",
  "body",
  "rating",
  "review_date",
  "source",
  "curated",
  "reviewer_name",
  "reviewer_email",
  "product_id",
  "product_handle",
  "reply",
  "reply_date",
  "picture_urls",
  "ip_address",
  "location",
];
const SHOPIFY = [
  "product_handle",
  "state",
  "rating",
  "title",
  "author",
  "email",
  "location",
  "body",
  "reply",
  "created_at",
  "replied_at",
];
const WOO = [
  "comment_ID",
  "comment_post_ID",
  "product_title",
  "comment_author",
  "comment_author_email",
  "comment_date",
  "comment_content",
  "comment_approved",
  "comment_parent",
  "rating",
  "verified",
];

describe("Spalten erkennen", () => {
  it("erkennt die Quelle", () => {
    expect(detectReviewSource(JUDGEME)).toBe("judgeme");
    expect(detectReviewSource(SHOPIFY)).toBe("shopify");
    expect(detectReviewSource(WOO)).toBe("woocommerce");
    expect(detectReviewSource(["Sterne", "Text", "SKU"])).toBeNull();
  });

  it("schlägt die Zuordnung vor", () => {
    expect(suggestReviewMapping(JUDGEME)).toMatchObject({
      title: 0,
      body: 1,
      rating: 2,
      date: 3,
      status: 5,
      name: 6,
      email: 7,
      productId: 8,
      handle: 9,
      reply: 10,
      replyDate: 11,
      pictures: 12,
    });
    expect(suggestReviewMapping(SHOPIFY)).toMatchObject({
      handle: 0,
      status: 1,
      name: 4,
      body: 7,
      date: 9,
      replyDate: 10,
    });
    expect(suggestReviewMapping(WOO)).toMatchObject({
      id: 0,
      productId: 1,
      productTitle: 2,
      name: 3,
      email: 4,
      body: 6,
      status: 7,
      parentId: 8,
      verified: 10,
    });
  });

  it("verlangt Sterne, Text und eine Artikel-Spalte", () => {
    expect(missingReviewColumn({ body: 1, handle: 2 })).toMatch(/Sternen/);
    expect(missingReviewColumn({ rating: 0, body: 1 })).toMatch(/Artikel/);
    expect(missingReviewColumn({ rating: 0, body: 1, sku: 2 })).toBeNull();
  });
});

describe("Werte lesen", () => {
  it("Status der drei Quellen", () => {
    expect(parseReviewStatus("ok")).toEqual({ status: "published", flag: null });
    expect(parseReviewStatus("not-yet")).toEqual({ status: "pending", flag: null });
    expect(parseReviewStatus("unpublished")).toEqual({ status: "pending", flag: null });
    expect(parseReviewStatus("spam")).toEqual({ status: "hidden", flag: "Werbung oder Spam" });
    expect(parseReviewStatus("1")).toEqual({ status: "published", flag: null });
    expect(parseReviewStatus("trash")).toBe("skip");
    expect(parseReviewStatus("vielleicht")).toBeNull();
  });

  it("Sterne", () => {
    expect(parseReviewRating("5")).toBe(5);
    expect(parseReviewRating("4,6")).toBe(5);
    expect(parseReviewRating("0")).toBeNull();
    expect(parseReviewRating("")).toBeNull();
  });

  it("Datum in den üblichen Schreibweisen", () => {
    const iso = (t: string) => parseReviewDate(t)?.toISOString();
    expect(iso("2023-05-01 12:34:56 UTC")).toBe("2023-05-01T12:34:56.000Z");
    expect(iso("2023-05-01T12:34:56+02:00")).toBe("2023-05-01T10:34:56.000Z");
    expect(iso("2023-05-01 12:34:56 +0200")).toBe("2023-05-01T10:34:56.000Z");
    expect(iso("2023-05-01 12:34:56")).toBe("2023-05-01T12:34:56.000Z");
    expect(iso("2023-05-01")).toBe("2023-05-01T12:00:00.000Z");
    expect(iso("01.05.2023")).toBe("2023-05-01T12:00:00.000Z");
    expect(iso("05/01/2023 08:15")).toBe("2023-05-01T08:15:00.000Z");
    expect(parseReviewDate("gestern")).toBeNull();
    expect(parseReviewDate("2999-01-01")).toBeNull();
  });
});

describe("Bewertungen bauen", () => {
  it("Judge.me: Antwort, Fotos, Spam, Kennung aus dem Inhalt", () => {
    const row = (over: Record<string, string>) => JUDGEME.map((h) => over[h] ?? "");
    const rows = [
      row({
        title: "Super",
        body: "Sehr <b>weich</b> &amp; warm",
        rating: "5",
        review_date: "2023-05-01 12:34:56 UTC",
        curated: "ok",
        reviewer_name: "Erika Mustermann",
        reviewer_email: "Erika@Example.com",
        product_id: "7001",
        product_handle: "merino-schal",
        reply: "Danke!",
        reply_date: "2023-05-02 08:00:00 UTC",
        picture_urls:
          "https://judgeme.imgix.net/a.jpg,https://judgeme.imgix.net/b.jpg,http://unsicher.example/c.jpg",
      }),
      row({ body: "Kaufe ich nie", rating: "1", curated: "spam", product_handle: "schal" }),
      row({ body: "ohne Sterne", product_handle: "schal" }),
      row({ body: "Gut", rating: "4", review_date: "irgendwann", product_handle: "schal" }),
      row({ body: "Gut", rating: "4" }),
    ];
    const built = buildReviews(rows, suggestReviewMapping(JUDGEME), "judgeme");
    expect(built.items).toHaveLength(2);
    const [first, spam] = built.items;
    expect(first).toMatchObject({
      row: 2,
      product: { externalId: "7001", handle: "merino-schal" },
      rating: 5,
      title: "Super",
      body: "Sehr weich & warm",
      name: "Erika Mustermann",
      email: "erika@example.com",
      status: "published",
      verified: false,
      reply: "Danke!",
      pictures: ["https://judgeme.imgix.net/a.jpg", "https://judgeme.imgix.net/b.jpg"],
    });
    expect(first!.ref).toMatch(/^judgeme:h:[0-9a-f]{32}$/);
    expect(first!.date?.toISOString()).toBe("2023-05-01T12:34:56.000Z");
    expect(spam).toMatchObject({ status: "hidden", flag: "Werbung oder Spam", name: "Anonym" });
    expect(built.problems.map((p) => p.row)).toEqual([4, 5, 6]);
    // Gleiche Datei, gleiche Kennungen – so erkennt ein zweiter Import, was schon da ist
    expect(buildReviews(rows, suggestReviewMapping(JUDGEME), "judgeme").items[0]!.ref).toBe(
      first!.ref,
    );
    expect(
      buildReviews([rows[0]!, rows[0]!], suggestReviewMapping(JUDGEME), "judgeme").problems,
    ).toEqual([{ row: 3, message: "Doppelt in der Datei." }]);
  });

  it("Shopify Product Reviews: Handle aus der ganzen Adresse", () => {
    const rows = [
      [
        "https://alt.example/products/Merino-Schal?variant=1",
        "published",
        "4",
        "Fein",
        "Max",
        "max@example.com",
        "",
        "Passt gut",
        "",
        "2022-11-03T09:00:00-05:00",
        "",
      ],
    ];
    const [review] = buildReviews(rows, suggestReviewMapping(SHOPIFY), "shopify").items;
    expect(review).toMatchObject({
      product: { handle: "merino-schal" },
      title: "Fein",
      reply: null,
    });
    expect(review!.date?.toISOString()).toBe("2022-11-03T14:00:00.000Z");
  });

  it("WooCommerce: Antworten des Shops landen an der Bewertung, Papierkorb zieht nicht um", () => {
    const rows = [
      [
        "11",
        "501",
        "Schal",
        "Anna",
        "anna@example.com",
        "2021-01-02 10:00:00",
        "<p>Toll</p>",
        "1",
        "0",
        "5",
        "1",
      ],
      [
        "12",
        "501",
        "Schal",
        "Shop",
        "shop@example.com",
        "2021-01-03 10:00:00",
        "Danke Anna",
        "1",
        "11",
        "",
        "0",
      ],
      [
        "13",
        "501",
        "Schal",
        "Bot",
        "bot@example.com",
        "2021-01-04 10:00:00",
        "Billig kaufen",
        "trash",
        "0",
        "5",
        "0",
      ],
      ["14", "502", "Mütze", "Ben", "", "2021-02-01 10:00:00", "Zu klein", "0", "0", "2", "0"],
      ["15", "501", "Schal", "Shop", "", "2021-02-01 10:00:00", "Hallo?", "1", "99", "", "0"],
    ];
    const built = buildReviews(rows, suggestReviewMapping(WOO), "woocommerce");
    expect(built.skipped).toBe(1);
    expect(built.items).toHaveLength(2);
    expect(built.items[0]).toMatchObject({
      ref: "woocommerce:11",
      product: { externalId: "501", title: "Schal" },
      body: "Toll",
      verified: true,
      reply: "Danke Anna",
    });
    expect(built.items[0]!.replyDate?.toISOString()).toBe("2021-01-03T10:00:00.000Z");
    expect(built.items[1]).toMatchObject({ ref: "woocommerce:14", status: "pending", email: null });
    expect(built.problems).toEqual([{ row: 6, message: "Antwort ohne zugehörige Bewertung." }]);
  });
});
