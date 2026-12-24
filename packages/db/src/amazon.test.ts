import { describe, expect, it } from "vitest";
import {
  AMAZON_MARKETPLACE,
  AMAZON_URLS,
  AmazonAuthError,
  amazonCarrier,
  amazonConfirmShipment,
  amazonConsentUrl,
  AmazonError,
  amazonExchangeCode,
  amazonItemAmounts,
  amazonLoginRedirect,
  amazonOfferBody,
  amazonOrdersSince,
  amazonOrderState,
  amazonPriceQuantityPatch,
  amazonProductsByEan,
  amazonPutListing,
  amazonSeller,
  amazonSubmissionError,
  centsFromAmazon,
  isAsin,
  normalizeAmazonOrder,
  type AmazonConfig,
  type AmazonOrder,
} from "./amazon.js";

/* Amazon-Anbindung (Phase N5–N7): Formate nach Amazons API-Modellen, ohne Netz. */

function fakeFetch(handler: (url: URL, init: RequestInit) => Response) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fn = (async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { fn, calls };
}

const config = (fetchFn?: typeof fetch, draft = false): AmazonConfig => ({
  appId: "amzn1.sellerapps.app.test",
  clientId: "amzn1.application-oa2-client.test",
  clientSecret: "geheim",
  redirectUri: "https://app.wawisys.com/api/amazon/verbinden",
  draft,
  urls: AMAZON_URLS,
  ...(fetchFn ? { fetch: fetchFn } : {}),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Amazon-Freigabe", () => {
  it("baut die Zustimmungsseite in Seller Central, im Entwurf mit version=beta", () => {
    const url = new URL(amazonConsentUrl(config(undefined, true), "s1"));
    expect(url.origin).toBe("https://sellercentral.amazon.de");
    expect(url.pathname).toBe("/apps/authorize/consent");
    expect(url.searchParams.get("application_id")).toBe("amzn1.sellerapps.app.test");
    expect(url.searchParams.get("state")).toBe("s1");
    expect(url.searchParams.get("version")).toBe("beta");
    expect(new URL(amazonConsentUrl(config(), "s1")).searchParams.has("version")).toBe(false);
  });

  it("schickt nur zu Amazon zurück, mit amazon_state, state und Rücksprung-Adresse", () => {
    const back = amazonLoginRedirect(config(), {
      callbackUri:
        "https://sellercentral.amazon.de/apps/authorize/confirm/amzn1.sellerapps.app.test",
      amazonState: "az",
      state: "s1",
    });
    const url = new URL(back!);
    expect(url.hostname).toBe("sellercentral.amazon.de");
    expect(url.searchParams.get("amazon_state")).toBe("az");
    expect(url.searchParams.get("state")).toBe("s1");
    expect(url.searchParams.get("redirect_uri")).toBe(config().redirectUri);
    for (const callbackUri of [
      "https://evil.example/apps/authorize/confirm",
      "http://sellercentral.amazon.de/x",
      "https://amazon.de.evil.example/x",
      "kein link",
    ])
      expect(amazonLoginRedirect(config(), { callbackUri, amazonState: "az", state: "s1" })).toBe(
        null,
      );
  });

  it("tauscht den Code bei Login with Amazon, invalid_grant heißt neu verbinden", async () => {
    const ok = fakeFetch(() =>
      json({ access_token: "Atza|a", expires_in: 3600, refresh_token: "Atzr|r" }),
    );
    const tokens = await amazonExchangeCode(config(ok.fn), "code-1");
    expect(tokens).toEqual({ accessToken: "Atza|a", expiresIn: 3600, refreshToken: "Atzr|r" });
    expect(ok.calls[0]!.url.toString()).toBe("https://api.amazon.com/auth/o2/token");
    const body = new URLSearchParams(String(ok.calls[0]!.init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("code-1");
    expect(body.get("redirect_uri")).toBe(config().redirectUri);
    expect(body.get("client_secret")).toBe("geheim");

    const denied = fakeFetch(() => json({ error: "invalid_grant" }, 400));
    await expect(amazonExchangeCode(config(denied.fn), "x")).rejects.toBeInstanceOf(
      AmazonAuthError,
    );
  });

  it("ruft mit x-amz-access-token und prüft Amazon.de", async () => {
    const f = fakeFetch(() =>
      json({
        payload: [
          { marketplace: { id: "ATVPDKIKX0DER" }, participation: { isParticipating: true } },
          {
            marketplace: { id: AMAZON_MARKETPLACE },
            participation: { isParticipating: true },
            storeName: "Rösterei Nord",
          },
        ],
      }),
    );
    expect(await amazonSeller({ config: config(f.fn), token: "Atza|a" })).toEqual({
      storeName: "Rösterei Nord",
    });
    const headers = f.calls[0]!.init.headers as Record<string, string>;
    expect(headers["x-amz-access-token"]).toBe("Atza|a");
    expect(headers["user-agent"]).toMatch(/^wawisys\//);
    expect(f.calls[0]!.url.origin).toBe("https://sellingpartnerapi-eu.amazon.com");

    const us = fakeFetch(() => json({ payload: [] }));
    await expect(amazonSeller({ config: config(us.fn), token: "a" })).rejects.toThrow(
      "nicht auf Amazon.de",
    );
  });

  it("macht aus Fehlern lesbare Meldungen", async () => {
    const expired = fakeFetch(() =>
      json(
        {
          errors: [{ code: "Unauthorized", message: "The access token you provided has expired." }],
        },
        403,
      ),
    );
    await expect(amazonSeller({ config: config(expired.fn), token: "a" })).rejects.toBeInstanceOf(
      AmazonAuthError,
    );
    const role = fakeFetch(() =>
      json(
        { errors: [{ code: "Unauthorized", message: "Access to requested resource is denied." }] },
        403,
      ),
    );
    await expect(amazonSeller({ config: config(role.fn), token: "a" })).rejects.toThrow(
      "Fehlt der App eine Rolle?",
    );
    const busy = fakeFetch(() => json({ errors: [{ code: "QuotaExceeded" }] }, 429));
    await expect(amazonSeller({ config: config(busy.fn), token: "a" })).rejects.toThrow(
      "begrenzt gerade",
    );
  });
});

describe("Amazon-Angebote", () => {
  it("sucht Produkte per EAN in Amazon.de", async () => {
    const f = fakeFetch(() =>
      json({
        numberOfResults: 1,
        items: [
          {
            asin: "B000TEST01",
            summaries: [
              { marketplaceId: AMAZON_MARKETPLACE, itemName: "Espresso 500 g", brand: "Nord" },
            ],
            images: [
              {
                marketplaceId: AMAZON_MARKETPLACE,
                images: [{ variant: "MAIN", link: "https://m.media-amazon.com/a.jpg", width: 500 }],
              },
            ],
          },
        ],
      }),
    );
    const products = await amazonProductsByEan(
      { config: config(f.fn), token: "a" },
      "4006381333931",
    );
    expect(products).toEqual([
      {
        asin: "B000TEST01",
        title: "Espresso 500 g",
        brand: "Nord",
        imageUrl: "https://m.media-amazon.com/a.jpg",
      },
    ]);
    const q = f.calls[0]!.url.searchParams;
    expect(f.calls[0]!.url.pathname).toBe("/catalog/2022-04-01/items");
    expect(q.get("identifiersType")).toBe("EAN");
    expect(q.get("marketplaceIds")).toBe(AMAZON_MARKETPLACE);
    expect(isAsin("B000TEST01")).toBe(true);
    expect(isAsin("b000test01")).toBe(false);
  });

  it("baut ein Angebot auf ein vorhandenes Produkt und ändert später nur Preis und Bestand", () => {
    const body = amazonOfferBody({ asin: "B000TEST01", price: 1290, quantity: 7 }) as {
      productType: string;
      requirements: string;
      attributes: Record<string, unknown[]>;
    };
    expect(body.productType).toBe("PRODUCT");
    expect(body.requirements).toBe("LISTING_OFFER_ONLY");
    expect(body.attributes.condition_type).toEqual([
      { value: "new_new", marketplace_id: AMAZON_MARKETPLACE },
    ]);
    expect(body.attributes.merchant_suggested_asin).toEqual([
      { value: "B000TEST01", marketplace_id: AMAZON_MARKETPLACE },
    ]);
    expect(body.attributes.purchasable_offer).toEqual([
      {
        currency: "EUR",
        audience: "ALL",
        marketplace_id: AMAZON_MARKETPLACE,
        our_price: [{ schedule: [{ value_with_tax: 12.9 }] }],
      },
    ]);
    expect(body.attributes.fulfillment_availability).toEqual([
      { fulfillment_channel_code: "DEFAULT", quantity: 7 },
    ]);
    const patch = amazonPriceQuantityPatch({ price: 999, quantity: -2 }) as {
      patches: { op: string; path: string; value: { quantity?: number }[] }[];
    };
    expect(patch.patches.map((p) => [p.op, p.path])).toEqual([
      ["merge", "/attributes/fulfillment_availability"],
      ["merge", "/attributes/purchasable_offer"],
    ]);
    expect(patch.patches[0]!.value[0]!.quantity).toBe(0);
  });

  it("schickt das Angebot an die SKU und liest Amazons Prüfergebnis", async () => {
    const f = fakeFetch(() =>
      json({
        sku: "K 1/a",
        status: "INVALID",
        submissionId: "x",
        issues: [
          { code: "90220", message: "„merchant_shipping_group“ fehlt.", severity: "ERROR" },
          { code: "1", message: "Nur ein Hinweis", severity: "WARNING" },
        ],
      }),
    );
    const result = await amazonPutListing(
      { config: config(f.fn), token: "a" },
      "A1SELLER",
      "K 1/a",
      amazonOfferBody({ asin: "B000TEST01", price: 100, quantity: 1 }),
    );
    expect(f.calls[0]!.init.method).toBe("PUT");
    expect(f.calls[0]!.url.pathname).toBe("/listings/2021-08-01/items/A1SELLER/K%201%2Fa");
    expect(amazonSubmissionError(result)).toBe("Amazon: „merchant_shipping_group“ fehlt.");
    expect(amazonSubmissionError({ status: "ACCEPTED", issues: [] })).toBe(null);
    expect(amazonSubmissionError(null)).toBe("Amazon hat das Angebot nicht angenommen.");
  });
});

const order: AmazonOrder = {
  orderId: "302-1234567-1234567",
  createdTime: "2026-12-24T09:00:00Z",
  salesChannel: { marketplaceId: AMAZON_MARKETPLACE },
  buyer: {
    buyerName: "Erika Muster",
    buyerEmail: "ABC123@marketplace.amazon.de",
    buyerPurchaseOrderNumber: "PO-7",
  },
  recipient: {
    deliveryAddress: {
      name: "Erika Muster",
      addressLine1: "Hauptstr. 1",
      addressLine2: "Hinterhaus",
      city: "Berlin",
      postalCode: "10115",
      countryCode: "DE",
      phone: "+49 30 1234",
    },
  },
  fulfillment: { fulfillmentStatus: "UNSHIPPED", fulfilledBy: "MERCHANT" },
  orderItems: [
    {
      orderItemId: "11111",
      quantityOrdered: 2,
      product: { sellerSku: "K-1", title: "Espresso 500 g" },
      proceeds: {
        // Bruttopreise wie in der EU: ITEM enthält die Steuer, TAX nennt nur den Anteil
        proceedsTotal: { amount: "27.30", currencyCode: "EUR" },
        breakdowns: [
          { type: "ITEM", subtotal: { amount: "25.80", currencyCode: "EUR" } },
          { type: "SHIPPING", subtotal: { amount: "3.50", currencyCode: "EUR" } },
          {
            type: "DISCOUNT",
            subtotal: { amount: "2.00", currencyCode: "EUR" },
            detailedBreakdowns: [
              { subtype: "ITEM", value: { amount: "2.00", currencyCode: "EUR" } },
            ],
          },
          { type: "TAX", subtotal: { amount: "4.36", currencyCode: "EUR" } },
        ],
      },
    },
  ],
};

describe("Amazon-Bestellungen", () => {
  it("legt nur freigegebene vom Händler an und erkennt Stornos", () => {
    expect(amazonOrderState(order)).toBe("import");
    const with_ = (fulfillment: AmazonOrder["fulfillment"]) => ({ ...order, fulfillment });
    expect(amazonOrderState(with_({ fulfillmentStatus: "PENDING" }))).toBe("wait");
    expect(amazonOrderState(with_({ fulfillmentStatus: "CANCELLED" }))).toBe("cancelled");
    expect(amazonOrderState(with_({ fulfillmentStatus: "SHIPPED" }))).toBe("import");
    expect(amazonOrderState(with_({ fulfillmentStatus: "UNSHIPPED", fulfilledBy: "AMAZON" }))).toBe(
      "wait",
    );
  });

  it("übernimmt Adresse, Beträge in Cent brutto und den Versandanteil", () => {
    const normalized = normalizeAmazonOrder(order);
    expect(normalized).toMatchObject({
      orderId: "302-1234567-1234567",
      buyer: "",
      email: "abc123@marketplace.amazon.de",
      phone: "+49 30 1234",
      note: "Bestellnummer des Käufers: PO-7",
      shippingCost: 350,
      lines: [{ lineItemId: "11111", sku: "K-1", quantity: 2, lineTotal: 2380 }],
    });
    expect(normalized.shippingAddress).toEqual({
      name: "Erika Muster",
      street: "Hauptstr. 1",
      street2: "Hinterhaus",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    });
    expect(normalized.billingAddress).toEqual(normalized.shippingAddress);
  });

  it("rechnet die Steuer dazu, wenn Amazon sie getrennt führt (Beispiel aus der Doku)", () => {
    const amounts = amazonItemAmounts({
      orderItemId: "1",
      quantityOrdered: 1,
      proceeds: {
        proceedsTotal: { amount: "29.16" },
        breakdowns: [
          { type: "ITEM", subtotal: { amount: "25.00" } },
          { type: "SHIPPING", subtotal: { amount: "5.00" } },
          {
            type: "DISCOUNT",
            subtotal: { amount: "3.00" },
            detailedBreakdowns: [{ subtype: "ITEM", value: { amount: "3.00" } }],
          },
          {
            type: "TAX",
            subtotal: { amount: "2.16" },
            detailedBreakdowns: [
              { subtype: "ITEM", value: { amount: "2.00" } },
              { subtype: "SHIPPING", value: { amount: "0.40" } },
              { subtype: "DISCOUNT", value: { amount: "0.24" } },
            ],
          },
        ],
      },
    });
    expect(amounts).toEqual({ goods: 2376, shipping: 540 });
    expect(amounts.goods + amounts.shipping).toBe(2916);
  });

  it("lehnt andere Währungen ab", () => {
    expect(centsFromAmazon({ amount: "12.34", currencyCode: "EUR" })).toBe(1234);
    expect(() => centsFromAmazon({ amount: "1", currencyCode: "GBP" })).toThrow(AmazonError);
  });

  it("holt Bestellungen seit dem letzten Lauf, Seite für Seite, nur vom Händler versendete", async () => {
    let page = 0;
    const f = fakeFetch(() => {
      page++;
      return page === 1
        ? json({
            orders: [order],
            pagination: { nextToken: "n2" },
            lastUpdatedBefore: "2026-12-24T09:58:00Z",
          })
        : json({ orders: [{ ...order, orderId: "302-2" }] });
    });
    const since = new Date("2026-12-24T09:00:00Z");
    const result = await amazonOrdersSince({ config: config(f.fn), token: "a" }, since);
    expect(result.orders.map((o) => o.orderId)).toEqual(["302-1234567-1234567", "302-2"]);
    expect(result.until.toISOString()).toBe("2026-12-24T09:58:00.000Z");
    const q = f.calls[0]!.url.searchParams;
    expect(f.calls[0]!.url.pathname).toBe("/orders/2026-01-01/orders");
    expect(q.get("lastUpdatedAfter")).toBe("2026-12-24T09:00:00.000Z");
    expect(q.get("fulfilledBy")).toBe("MERCHANT");
    expect(q.get("includedData")).toBe("BUYER,RECIPIENT,PROCEEDS,FULFILLMENT");
    expect(f.calls[1]!.url.searchParams.get("paginationToken")).toBe("n2");
  });

  it("meldet den Versand mit Positionen, Versanddienst und Sendungsnummer", async () => {
    const f = fakeFetch(() => new Response(null, { status: 204 }));
    await amazonConfirmShipment({ config: config(f.fn), token: "a" }, "302-1", {
      items: [{ orderItemId: "11111", quantity: 2 }],
      ...(() => {
        const c = amazonCarrier("dhl");
        return { carrierCode: c.code, carrierName: c.name };
      })(),
      trackingNumber: "00340434",
      shippedAt: new Date("2026-12-24T12:00:00Z"),
    });
    expect(f.calls[0]!.url.pathname).toBe("/orders/v0/orders/302-1/shipmentConfirmation");
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({
      marketplaceId: AMAZON_MARKETPLACE,
      packageDetail: {
        packageReferenceId: "1",
        carrierCode: "DHL",
        trackingNumber: "00340434",
        shipDate: "2026-12-24T12:00:00.000Z",
        orderItems: [{ orderItemId: "11111", quantity: 2 }],
      },
    });
    expect(amazonCarrier("post")).toEqual({ code: "Deutsche Post", name: null });
    expect(amazonCarrier("other")).toEqual({ code: "Other", name: "Anderer Versanddienst" });
    expect(amazonCarrier(null).code).toBe("Other");
  });
});
