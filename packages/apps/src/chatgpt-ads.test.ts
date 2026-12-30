import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FeedProduct } from "@wawisys/db";
import {
  buildFeed,
  buildOrderEvent,
  chatgptAdsFormSchema,
  eventsBody,
  FEED_COLUMNS,
  feedToCsv,
  hashEmail,
  hashName,
  money,
  normalizePhone,
  pixelBaseScript,
  plainText,
  sendEvents,
  validGtin,
} from "./chatgpt-ads";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

const ctx = {
  shopOrigin: "https://studioluy.de",
  mediaOrigin: "https://studioluy.de",
  brand: "Studio Luy",
  sellerName: "Studio Luy",
};

function product(overrides: Partial<FeedProduct> = {}): FeedProduct {
  return {
    id: "p1",
    slug: "noa-tischset",
    title: "NOA Tischset",
    description: "**Handgemacht** aus Filz, <b>waschbar</b>.",
    brand: "",
    category: "Tischsets",
    delivery: "ship",
    membersOnly: false,
    subscriptionOnly: false,
    box: false,
    variants: [
      {
        id: "v1",
        sku: "NOA-1",
        ean: "4006381333931",
        optionValues: {},
        priceGross: 3900,
        stock: 4,
        weight: null,
        contentAmount: null,
        contentUnit: null,
      },
    ],
    images: [{ basePath: "t/p1/a", widths: [320, 640, 1280, 1920], variantId: null }],
    ...overrides,
  };
}

describe("Produktfeed", () => {
  it("nimmt die Marke des Artikels, sonst die aus den Einstellungen", () => {
    expect(buildFeed([product()], ctx).rows[0]!.brand).toBe("Studio Luy");
    expect(buildFeed([product({ brand: "Filzwerk" })], ctx).rows[0]!.brand).toBe("Filzwerk");
  });

  it("baut eine Zeile im OpenAI-Schema", () => {
    const { rows, skipped, excluded } = buildFeed([product()], ctx);
    expect(skipped).toEqual([]);
    expect(excluded).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      item_id: "NOA-1",
      group_id: "",
      title: "NOA Tischset",
      description: "Handgemacht aus Filz, waschbar .",
      url: "https://studioluy.de/produkt/noa-tischset",
      image_url: "https://studioluy.de/media/t/p1/a-1280.webp",
      availability: "in_stock",
      price: "39.00 EUR",
      gtin: "4006381333931",
      is_ads_eligible: "true",
      ads_metadata: '{"product_line":"Tischsets","custom_label_1":"regular"}',
      return_policy: "https://studioluy.de/widerruf",
    });
  });

  it("führt Varianten mit gemeinsamer group_id und eigenem Bild", () => {
    const p = product({
      variants: [
        {
          id: "a",
          sku: "S-ROT",
          ean: null,
          optionValues: { Farbe: "Rot" },
          priceGross: 2200,
          stock: 0,
          weight: null,
          contentAmount: null,
          contentUnit: null,
        },
        {
          id: "b",
          sku: "S-BLAU",
          ean: "123",
          optionValues: { Farbe: "Blau" },
          priceGross: 2200,
          stock: 2,
          weight: null,
          contentAmount: null,
          contentUnit: null,
        },
      ],
      images: [
        { basePath: "x/allg", widths: [640], variantId: null },
        { basePath: "x/blau", widths: [640], variantId: "b" },
      ],
    });
    const { rows } = buildFeed([p], ctx);
    expect(rows.map((r) => r.group_id)).toEqual(["p1", "p1"]);
    expect(rows[0]).toMatchObject({
      title: "NOA Tischset – Rot",
      availability: "out_of_stock",
      variant_dict: '{"Farbe":"Rot"}',
      listing_has_variations: "true",
    });
    expect(rows[1]!.image_url).toContain("x/blau-640");
    expect(rows[1]!.additional_image_urls).toContain("x/allg-640");
    expect(rows[1]!.gtin).toBe("");
  });

  it("trägt Bewertungen des Artikels ein, ohne Bewertungen bleiben die Spalten leer (R5)", () => {
    const [withReviews] = buildFeed(
      [product({ reviews: { count: 12, average: 4.4166 } })],
      ctx,
    ).rows;
    expect(withReviews).toMatchObject({ review_count: "12", star_rating: "4.42" });
    const [none] = buildFeed([product()], ctx).rows;
    expect(none).toMatchObject({ review_count: "", star_rating: "" });
  });

  it("schließt Mitglieder-, Abo- und Box-Artikel aus und überspringt ohne Bild", () => {
    const result = buildFeed(
      [
        product({ id: "m", membersOnly: true }),
        product({ id: "s", subscriptionOnly: true }),
        product({ id: "b", box: true }),
        product({ id: "i", images: [] }),
      ],
      ctx,
    );
    expect(result.rows).toHaveLength(0);
    expect(result.excluded.map((e) => e.reason)).toEqual([
      "Nur für Mitglieder",
      "Nur im Abo erhältlich",
      "Abo-Box",
    ]);
    expect(result.skipped).toEqual([{ title: "NOA Tischset", reason: "Kein Bild" }]);
  });

  it("ist ohne Versand immer lieferbar", () => {
    const p = product({ delivery: "none" });
    p.variants[0]!.stock = 0;
    expect(buildFeed([p], ctx).rows[0]!.availability).toBe("in_stock");
  });

  it("schreibt CSV mit Kopfzeile und Anführungszeichen", () => {
    const { rows } = buildFeed([product({ title: 'Set "Lou", 2er' })], ctx);
    const csv = feedToCsv(rows);
    const [head, line] = csv.split("\r\n");
    expect(head).toBe(FEED_COLUMNS.join(","));
    expect(line).toContain('"Set ""Lou"", 2er"');
    expect(line).toContain('"{""product_line"":""Tischsets"",""custom_label_1"":""regular""}"');
  });

  it("formatiert Preise und prüft GTINs", () => {
    expect(money(14500)).toBe("145.00 EUR");
    expect(money(5)).toBe("0.05 EUR");
    expect(validGtin("4006381333931")).toBe(true);
    expect(validGtin("4006381333932")).toBe(false);
    expect(validGtin("96385074")).toBe(true);
    expect(validGtin(null)).toBe(false);
  });

  it("macht aus Beschreibungen reinen Text", () => {
    expect(plainText("# Titel\n\n[Link](https://x.de) &nbsp; <i>kursiv</i>")).toBe(
      "Titel Link kursiv",
    );
    expect(plainText("a".repeat(20), 10)).toHaveLength(10);
  });
});

describe("Conversions API", () => {
  const input = {
    eventId: "wws-o1",
    timestampMs: 1_773_892_800_000,
    sourceUrl: "https://studioluy.de/kasse",
    amount: 7800,
    currency: "EUR",
    email: "  Erika@Example.COM ",
    phone: "0171 2345678",
    name: "Erika Maria Mustermann",
    postalCode: "10115",
    city: "Berlin",
    country: "de",
    items: [{ sku: "NOA-2", title: "NOA 2er Tischset", quantity: 1 }],
    oppref: "opp_1",
    obref: "ob_1",
    ipAddress: "203.0.113.1",
    userAgent: "Mozilla/5.0",
  };

  it("baut order_created mit gehashten Kundendaten", () => {
    const event = buildOrderEvent(input);
    expect(event).toMatchObject({
      id: "wws-o1",
      type: "order_created",
      oppref: "opp_1",
      action_source: "web",
      data: {
        type: "contents",
        amount: 7800,
        currency: "EUR",
        contents: [{ id: "NOA-2", name: "NOA 2er Tischset", content_type: "product", quantity: 1 }],
      },
    });
    expect(event.user).toEqual({
      emails_sha256: [sha("erika@example.com")],
      phone_numbers_sha256: [sha("491712345678")],
      first_names_sha256: [sha("erikamaria")],
      last_names_sha256: [sha("mustermann")],
      postal_codes: ["10115"],
      cities: ["Berlin"],
      countries: ["DE"],
      obref: "ob_1",
      ip_address: "203.0.113.1",
      user_agent: "Mozilla/5.0",
    });
  });

  it("lässt fehlende Angaben weg", () => {
    const event = buildOrderEvent({
      ...input,
      oppref: null,
      obref: null,
      ipAddress: null,
      phone: null,
    });
    expect(event).not.toHaveProperty("oppref");
    expect(event.user).not.toHaveProperty("obref");
    expect(event.user).not.toHaveProperty("phone_numbers_sha256");
  });

  it("normalisiert Telefon und Namen wie OpenAI verlangt", () => {
    expect(normalizePhone("+49 (171) 234-5678")).toBe("491712345678");
    expect(normalizePhone("0043 664 1234567")).toBe("436641234567");
    expect(normalizePhone("0664 1234567", "AT")).toBe("436641234567");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("0612 345678", "FR")).toBeNull();
    expect(hashName("O'Brien-Smith")).toBe(sha("obriensmith"));
    expect(hashEmail("A@B.de")).toBe(sha("a@b.de"));
  });

  it("sendet mit Bearer-Schlüssel und meldet Wiederholung bei 5xx", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{"accepted_events":1}', { status: 200 });
    }) as unknown as typeof fetch;
    const body = eventsBody([buildOrderEvent(input)], true);
    const result = await sendEvents("TXa1", "sk-1", body, ok);
    expect(result).toEqual({ ok: true, status: 200, body: '{"accepted_events":1}', retry: false });
    expect(calls[0]!.url).toBe("https://bzr.openai.com/v1/events?pid=TXa1");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer sk-1");
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({
      validate_only: true,
      integration_source: "wawisys",
    });

    const down = (async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    expect((await sendEvents("p", "k", body, down)).retry).toBe(true);
    const bad = (async () => new Response("bad", { status: 401 })) as unknown as typeof fetch;
    expect(await sendEvents("p", "k", body, bad)).toMatchObject({ ok: false, retry: false });
  });
});

describe("Einstellungen und Pixel", () => {
  it("liest das Formular mit Checkboxen", () => {
    const parsed = chatgptAdsFormSchema.parse({
      feedEnabled: "on",
      conversionsEnabled: "on",
      pixelId: "TXa_1",
      sendOn: ["paid", "shipped"],
      consentCategory: "marketing",
    });
    expect(parsed).toMatchObject({
      feedEnabled: true,
      conversionsEnabled: true,
      pixelOrder: false,
      validateOnly: false,
      apiKey: "",
    });
    expect(chatgptAdsFormSchema.safeParse({ pixelId: "<x>", sendOn: [] }).success).toBe(false);
  });

  it("baut das Pixel-Snippet ohne Einschleusung", () => {
    const script = pixelBaseScript('TX"</script>');
    expect(script).toContain("bzrcdn.openai.com/sdk/oaiq.min.js");
    expect(script).not.toContain("</script>");
  });
});
