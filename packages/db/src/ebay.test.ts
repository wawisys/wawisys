import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EBAY_URLS,
  ebayBulkPriceQuantity,
  ebayCarrier,
  ebayChallengeResponse,
  ebayConsentUrl,
  ebayExchangeCode,
  ebayGroupProblems,
  ebayInventoryGroup,
  ebayInventoryItem,
  ebayListingProblems,
  ebayOffer,
  ebayOrderState,
  ebayPem,
  ebayPublishGroup,
  EbayAuthError,
  EbayError,
  ebayShip,
  ebayVariantAspects,
  ebayWithdrawGroup,
  formatAspects,
  normalizeEbayOrder,
  parseAspects,
  parseEbayDeletion,
  parseEbaySignature,
  verifyEbaySignature,
  type EbayConfig,
  type EbayGroupInput,
  type EbayListingInput,
  type EbayOrder,
} from "./ebay.js";

/* eBay-Anbindung (Phase N): Formate nach den OpenAPI-Beschreibungen von eBay, ohne Netz. */

function fakeFetch(handler: (url: URL, init: RequestInit) => Response) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fn = (async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { fn, calls };
}

const config = (fetchFn?: typeof fetch): EbayConfig => ({
  clientId: "wawisys-App-PRD",
  clientSecret: "geheim",
  ruName: "wawisys-wawisys-PRD-abc",
  urls: EBAY_URLS.sandbox,
  ...(fetchFn ? { fetch: fetchFn } : {}),
});

const listing: EbayListingInput = {
  sku: "K-1",
  title: "Kaffee Espresso 500 g",
  description: "Kräftig.",
  ean: "4006381333931",
  imageUrls: ["https://demo.wawisys.com/media/a-960.webp"],
  aspects: { Marke: ["Rösterei"] },
  quantity: 7,
  price: 1290,
  categoryId: "179185",
  merchantLocationKey: "wawisys",
  fulfillmentPolicyId: "f1",
  paymentPolicyId: "p1",
  returnPolicyId: "r1",
  weight: 550,
};

describe("eBay-Anmeldung", () => {
  it("baut die Zustimmungsseite mit RuName als redirect_uri", () => {
    const url = new URL(ebayConsentUrl(config(), "abc"));
    expect(url.origin).toBe("https://auth.sandbox.ebay.com");
    expect(url.pathname).toBe("/oauth2/authorize");
    expect(url.searchParams.get("redirect_uri")).toBe("wawisys-wawisys-PRD-abc");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("abc");
    expect(url.searchParams.get("scope")).toContain("sell.inventory");
    expect(url.searchParams.get("scope")).toContain("sell.fulfillment");
  });

  it("tauscht den Code mit Basic-Anmeldung, lehnt invalid_grant als Auth-Fehler ab", async () => {
    const ok = fakeFetch(() =>
      Response.json({
        access_token: "v^1.1#a",
        expires_in: 7200,
        refresh_token: "v^1.1#r",
        refresh_token_expires_in: 47304000,
      }),
    );
    const tokens = await ebayExchangeCode(config(ok.fn), "code-1");
    expect(tokens).toMatchObject({ accessToken: "v^1.1#a", refreshToken: "v^1.1#r" });
    const call = ok.calls[0]!;
    expect(call.url.href).toBe("https://api.sandbox.ebay.com/identity/v1/oauth2/token");
    const headers = call.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(
      `Basic ${Buffer.from("wawisys-App-PRD:geheim").toString("base64")}`,
    );
    const body = new URLSearchParams(String(call.init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("redirect_uri")).toBe("wawisys-wawisys-PRD-abc");

    const bad = fakeFetch(() =>
      Response.json({ error: "invalid_grant", error_description: "expired" }, { status: 400 }),
    );
    await expect(ebayExchangeCode(config(bad.fn), "x")).rejects.toBeInstanceOf(EbayAuthError);
  });
});

describe("eBay-Angebote", () => {
  it("prüft Pflichtangaben vor dem Einstellen", () => {
    expect(ebayListingProblems(listing)).toEqual([]);
    expect(
      ebayListingProblems({ ...listing, imageUrls: [], categoryId: "", returnPolicyId: "" }),
    ).toEqual([
      "eBay braucht mindestens ein Bild.",
      "Bitte eine eBay-Kategorie wählen.",
      "Bitte unter Einstellungen → Marktplätze die eBay-Richtlinien wählen.",
    ]);
    expect(ebayListingProblems({ ...listing, title: "x".repeat(81) })).toHaveLength(1);
  });

  it("baut Artikel und Festpreis-Angebot für EBAY_DE", () => {
    expect(ebayInventoryItem(listing)).toEqual({
      condition: "NEW",
      availability: { shipToLocationAvailability: { quantity: 7 } },
      product: {
        title: "Kaffee Espresso 500 g",
        description: "Kräftig.",
        imageUrls: ["https://demo.wawisys.com/media/a-960.webp"],
        aspects: { Marke: ["Rösterei"] },
        ean: ["4006381333931"],
      },
      packageWeightAndSize: { weight: { value: 550, unit: "GRAM" } },
    });
    expect(ebayOffer(listing)).toMatchObject({
      sku: "K-1",
      marketplaceId: "EBAY_DE",
      format: "FIXED_PRICE",
      availableQuantity: 7,
      categoryId: "179185",
      merchantLocationKey: "wawisys",
      listingPolicies: { fulfillmentPolicyId: "f1", paymentPolicyId: "p1", returnPolicyId: "r1" },
      pricingSummary: { price: { value: "12.90", currency: "EUR" } },
    });
  });

  it("liest und schreibt Artikelmerkmale", () => {
    expect(parseAspects("Marke: Acme\nFarbe: Rot, Blau\n\n")).toEqual({
      Marke: ["Acme"],
      Farbe: ["Rot", "Blau"],
    });
    expect(parseAspects("Marke Acme")).toBe("Zeile 1: bitte „Merkmal: Wert“ schreiben.");
    expect(formatAspects({ Marke: ["Acme"], Farbe: ["Rot", "Blau"] })).toBe(
      "Marke: Acme\nFarbe: Rot, Blau",
    );
  });

  it("überträgt Bestand und Preis auf Artikel- und Angebotsebene, Fehler je SKU", async () => {
    const f = fakeFetch(() =>
      Response.json({
        responses: [
          { sku: "A", offerId: "1", statusCode: 200 },
          {
            sku: "B",
            offerId: "2",
            statusCode: 400,
            errors: [{ longMessage: "Angebot beendet." }],
          },
        ],
      }),
    );
    const result = await ebayBulkPriceQuantity({ config: config(f.fn), token: "t" }, [
      { sku: "A", offerId: "1", quantity: 3, price: 500 },
      { sku: "B", offerId: "2", quantity: 0, price: 990 },
    ]);
    expect(result.get("A")).toBeNull();
    expect(result.get("B")).toBe("eBay: Angebot beendet.");
    const body = JSON.parse(String(f.calls[0]!.init.body));
    expect(body.requests[0]).toEqual({
      sku: "A",
      shipToLocationAvailability: { quantity: 3 },
      offers: [{ offerId: "1", availableQuantity: 3, price: { value: "5.00", currency: "EUR" } }],
    });
  });

  it("macht aus eBay-Fehlern lesbare Meldungen, 401 heißt neu verbinden", async () => {
    const f = fakeFetch((url) =>
      url.pathname.includes("shipping_fulfillment")
        ? Response.json(
            { errors: [{ errorId: 32100, longMessage: "Ungültige Sendungsnummer." }] },
            { status: 400 },
          )
        : new Response("", { status: 401 }),
    );
    const c = { config: config(f.fn), token: "t" };
    const ship = {
      lineItems: [{ lineItemId: "1", quantity: 1 }],
      carrierCode: "DHL",
      trackingNumber: "x",
      shippedAt: new Date("2026-12-24T10:00:00Z"),
    };
    await expect(ebayShip(c, "o-1", ship)).rejects.toThrow("eBay: Ungültige Sendungsnummer.");
    await expect(ebayShip(c, "o-1", ship)).rejects.toBeInstanceOf(EbayError);
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({
      lineItems: [{ lineItemId: "1", quantity: 1 }],
      shippedDate: "2026-12-24T10:00:00.000Z",
      shippingCarrierCode: "DHL",
      trackingNumber: "x",
    });
    expect(f.calls[0]!.url.host).toBe("apiz.sandbox.ebay.com");
  });

  it("kennt die Versanddienste", () => {
    expect(ebayCarrier("dhl")).toBe("DHL");
    expect(ebayCarrier("post")).toBe("DeutschePost");
    expect(ebayCarrier("other")).toBeNull();
    expect(ebayCarrier(null)).toBeNull();
  });
});

describe("eBay-Variantengruppen", () => {
  const group: EbayGroupInput = {
    groupKey: "artikel-shirt",
    title: "T-Shirt Bio",
    description: "Weich.",
    imageUrls: ["https://demo.wawisys.com/media/shirt-960.webp"],
    aspects: { Marke: ["Nord"], Größe: ["egal"] },
    options: ["Farbe", "Größe"],
    variants: [
      {
        sku: "TS-R-S",
        optionValues: { Farbe: "Rot", Größe: "S" },
        imageUrls: ["https://demo.wawisys.com/media/rot-960.webp"],
      },
      { sku: "TS-R-M", optionValues: { Farbe: "Rot", Größe: "M" }, imageUrls: [] },
      { sku: "TS-B-S", optionValues: { Farbe: "Blau", Größe: "S" }, imageUrls: [] },
    ],
  };

  it("Gruppe: Varianten, Auswahl je Option, Bild wechselt mit der ersten Option", () => {
    expect(ebayGroupProblems(group)).toEqual([]);
    expect(ebayInventoryGroup(group)).toEqual({
      title: "T-Shirt Bio",
      description: "Weich.",
      imageUrls: [
        "https://demo.wawisys.com/media/shirt-960.webp",
        "https://demo.wawisys.com/media/rot-960.webp",
      ],
      aspects: { Marke: ["Nord"], Größe: ["egal"] },
      variantSKUs: ["TS-R-S", "TS-R-M", "TS-B-S"],
      variesBy: {
        specifications: [
          { name: "Farbe", values: ["Rot", "Blau"] },
          { name: "Größe", values: ["S", "M"] },
        ],
        aspectsImageVariesBy: ["Farbe"],
      },
    });
    const plain = { ...group, variants: group.variants.map((v) => ({ ...v, imageUrls: [] })) };
    expect(ebayInventoryGroup(plain).variesBy).not.toHaveProperty("aspectsImageVariesBy");
  });

  it("Merkmale je Variante: Optionen gehen vor gleichnamigen gemeinsamen", () => {
    expect(ebayVariantAspects(group.aspects, group.options, { Farbe: "Rot", Größe: "S" })).toEqual({
      Marke: ["Nord"],
      Größe: ["S"],
      Farbe: ["Rot"],
    });
  });

  it("nennt, was fehlt: keine Variante, doppelte oder fehlende Optionen", () => {
    expect(ebayGroupProblems({ ...group, variants: [] })).toContain(
      "Bitte mindestens eine Variante anhaken.",
    );
    const twice = { ...group, variants: [group.variants[0]!, { ...group.variants[0]!, sku: "X" }] };
    expect(ebayGroupProblems(twice)).toContain(
      "Zwei Varianten haben dieselben Optionen – eBay kann sie nicht unterscheiden.",
    );
    const missing = {
      ...group,
      variants: [{ sku: "Y", optionValues: { Farbe: "Rot" }, imageUrls: [] }],
    };
    expect(ebayGroupProblems(missing)).toContain(
      "Jede Variante braucht einen Wert für jede Option.",
    );
  });

  it("veröffentlicht und beendet über den Gruppenschlüssel auf EBAY_DE", async () => {
    const { fn, calls } = fakeFetch((url) =>
      url.pathname.endsWith("publish_by_inventory_item_group")
        ? Response.json({ listingId: "110000000777" })
        : new Response(null, { status: 204 }),
    );
    const c = { config: config(fn), token: "t" };
    expect(await ebayPublishGroup(c, group.groupKey)).toBe("110000000777");
    await ebayWithdrawGroup(c, group.groupKey);
    expect(
      calls.map((x) => [x.init.method, x.url.pathname, JSON.parse(String(x.init.body))]),
    ).toEqual([
      [
        "POST",
        "/sell/inventory/v1/offer/publish_by_inventory_item_group",
        { inventoryItemGroupKey: group.groupKey, marketplaceId: "EBAY_DE" },
      ],
      [
        "POST",
        "/sell/inventory/v1/offer/withdraw_by_inventory_item_group",
        { inventoryItemGroupKey: group.groupKey, marketplaceId: "EBAY_DE" },
      ],
    ]);
  });
});

describe("eBay-Bestellungen", () => {
  const order: EbayOrder = {
    orderId: "12-34567-89012",
    creationDate: "2026-12-24T08:00:00.000Z",
    orderPaymentStatus: "PAID",
    cancelStatus: { cancelState: "NONE_REQUESTED" },
    buyer: {
      username: "kaeufer_1",
      buyerRegistrationAddress: {
        fullName: "Max Käufer",
        email: "Abc123@members.ebay.com",
        contactAddress: {
          addressLine1: "Weg 2",
          city: "Köln",
          postalCode: "50667",
          countryCode: "DE",
        },
      },
    },
    pricingSummary: { deliveryCost: { value: "4.90", currency: "EUR" } },
    fulfillmentStartInstructions: [
      {
        shippingStep: {
          shipTo: {
            fullName: "Mia Empfänger",
            contactAddress: {
              addressLine1: "Allee 5",
              addressLine2: "Hinterhaus",
              city: "Bonn",
              postalCode: "53111",
              countryCode: "DE",
            },
            primaryPhone: { phoneNumber: "0228 123" },
          },
        },
      },
    ],
    lineItems: [
      {
        lineItemId: "100",
        sku: "K-1",
        title: "Kaffee",
        quantity: 2,
        lineItemCost: { value: "25.80", currency: "EUR" },
        discountedLineItemCost: { value: "24.00", currency: "EUR" },
      },
    ],
  };

  it("legt nur bezahlte an und erkennt Stornos", () => {
    expect(ebayOrderState(order)).toBe("import");
    expect(ebayOrderState({ ...order, orderPaymentStatus: "PENDING" })).toBe("wait");
    expect(ebayOrderState({ ...order, cancelStatus: { cancelState: "CANCELED" } })).toBe(
      "cancelled",
    );
  });

  it("übernimmt Adressen, Beträge in Cent und den Rabatt von eBay", () => {
    expect(normalizeEbayOrder(order)).toEqual({
      orderId: "12-34567-89012",
      createdAt: new Date("2026-12-24T08:00:00.000Z"),
      buyer: "kaeufer_1",
      email: "abc123@members.ebay.com",
      phone: "0228 123",
      billingAddress: {
        name: "Max Käufer",
        street: "Weg 2",
        postalCode: "50667",
        city: "Köln",
        country: "DE",
      },
      shippingAddress: {
        name: "Mia Empfänger",
        street: "Allee 5",
        street2: "Hinterhaus",
        postalCode: "53111",
        city: "Bonn",
        country: "DE",
      },
      note: "",
      lines: [{ lineItemId: "100", sku: "K-1", title: "Kaffee", quantity: 2, lineTotal: 2400 }],
      shippingCost: 490,
    });
  });

  it("lehnt andere Währungen ab", () => {
    expect(() =>
      normalizeEbayOrder({
        ...order,
        pricingSummary: { deliveryCost: { value: "1.00", currency: "GBP" } },
      }),
    ).toThrow("GBP");
  });
});

describe("Kontolöschung bei eBay", () => {
  it("beantwortet die Prüfung mit SHA-256 über Code, Prüfwort und Adresse", () => {
    const expected = createHash("sha256")
      .update("123" + "t".repeat(32) + "https://app.wawisys.com/api/ebay/konto-loeschung")
      .digest("hex");
    expect(
      ebayChallengeResponse(
        "123",
        "t".repeat(32),
        "https://app.wawisys.com/api/ebay/konto-loeschung",
      ),
    ).toBe(expected);
  });

  it("prüft die Signatur wie eBays SDK (ECDSA, SHA-1) und liest die Löschung", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const body = JSON.stringify({
      metadata: { topic: "MARKETPLACE_ACCOUNT_DELETION", schemaVersion: "1.0" },
      notification: {
        notificationId: "n-1",
        data: { username: "kaeufer_1", userId: "u-1", eiasToken: "x" },
      },
    });
    const signature = createSign("sha1").update(body).sign(privateKey, "base64");
    const header = Buffer.from(
      JSON.stringify({ alg: "ECDSA", kid: "k-1", signature, digest: "SHA1" }),
    ).toString("base64");
    const parsed = parseEbaySignature(header)!;
    expect(parsed.kid).toBe("k-1");
    // eBay schickt den Schlüssel ohne Zeilenumbruch nach dem Kopf
    const oneLine = pem.replace(/\n/g, "");
    expect(ebayPem(oneLine)).toContain("-----BEGIN PUBLIC KEY-----\n");
    expect(verifyEbaySignature(body, parsed.signature, oneLine)).toBe(true);
    expect(
      verifyEbaySignature(body.replace("kaeufer_1", "kaeufer_2"), parsed.signature, oneLine),
    ).toBe(false);
    expect(parseEbayDeletion(body)).toEqual({ username: "kaeufer_1", userId: "u-1" });
    expect(parseEbayDeletion('{"metadata":{"topic":"OTHER"}}')).toBeNull();
    expect(parseEbaySignature("kein-json")).toBeNull();
  });
});
