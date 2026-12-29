import { describe, expect, it } from "vitest";
import {
  centsFromOtto,
  countryFromOtto,
  countryToOtto,
  OTTO_URLS,
  OttoAuthError,
  ottoAuthorizeUrl,
  ottoCarrier,
  ottoCategory,
  ottoCompliance,
  ottoCreateShipment,
  ottoDescriptionHtml,
  OttoError,
  ottoErrorText,
  ottoInstallation,
  ottoInstallationToken,
  ottoInstallUrl,
  ottoOrdersSince,
  ottoOrderState,
  ottoProductBody,
  ottoProductProblems,
  ottoSearch,
  ottoSetQuantities,
  ottoShipmentPositions,
  ottoTaskResult,
  ottoUploadProducts,
  ottoVat,
  normalizeOttoOrder,
  type OttoConfig,
  type OttoOrder,
  type OttoProductInput,
} from "./otto.js";

/* OTTO-Anbindung (Phase N8–N10): Formate nach der OpenAPI von OTTO Market, ohne Netz. */

function fakeFetch(handler: (url: URL, init: RequestInit) => Response) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fn = (async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { fn, calls };
}

const config = (fetchFn?: typeof fetch): OttoConfig => ({
  appId: "app-1",
  clientId: "client-1",
  clientSecret: "geheim",
  redirectUri: "https://app.wawisys.com/api/otto/verbinden",
  installUrl: "https://portal.otto.market/apps/app-1/install",
  urls: OTTO_URLS.sandbox,
  ...(fetchFn ? { fetch: fetchFn } : {}),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const distributor = {
  name: "Rösterei Nord GmbH",
  address: "Hafenstraße 1, 20457 Hamburg, Deutschland",
  regionCode: "DE",
  email: "info@roesterei.test",
  url: "",
  phone: "040 123",
  role: "DISTRIBUTOR" as const,
};

const product = (overrides: Partial<OttoProductInput> = {}): OttoProductInput => ({
  productReference: "abc123",
  sku: "KAFFEE-500",
  ean: "4006381333931",
  title: "Kaffee Hausmischung",
  description: "Kräftig & mild.\n\nFrisch <geröstet>.",
  category: "Kaffee",
  brandId: "BRAND1",
  attributes: { Röstgrad: ["mittel"], Leer: [""] },
  imageUrls: ["https://shop.test/media/a-1600.jpg"],
  price: 1290,
  taxRate: 7,
  distributor,
  manufacturer: null,
  food: false,
  shopUrl: "https://shop.test/produkt/kaffee",
  ...overrides,
});

describe("OTTO-Installation und Anmeldung", () => {
  it("hängt den state an den Installationslink und baut die Anmeldung", () => {
    expect(new URL(ottoInstallUrl(config(), "s1")).searchParams.get("state")).toBe("s1");
    const url = new URL(ottoAuthorizeUrl(config(), "s2"));
    expect(url.origin).toBe("https://sandbox.api.otto.market");
    expect(url.pathname).toBe("/oauth2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "client-1",
      redirect_uri: "https://app.wawisys.com/api/otto/verbinden",
      scope: "installation partnerId",
      state: "s2",
    });
  });

  it("liest die Installation und holt ein Installations-Token mit den Bereichen", async () => {
    const { fn, calls } = fakeFetch((url) =>
      url.pathname === "/v1/apps/app-1/installation"
        ? json({ installationId: "inst-9", appVersion: "V1" })
        : json({ access_token: "inst-token", expires_in: 1800 }),
    );
    expect(await ottoInstallation(config(fn), "user-token")).toBe("inst-9");
    expect(new Headers(calls[0]!.init.headers).get("authorization")).toBe("Bearer user-token");
    const token = await ottoInstallationToken(config(fn), "dev-token", "inst-9");
    expect(token).toEqual({ accessToken: "inst-token", expiresIn: 1800 });
    expect(calls[1]!.url.pathname).toBe("/v1/apps/app-1/installations/inst-9/accessToken");
    expect(new URLSearchParams(String(calls[1]!.init.body)).get("scope")).toBe(
      "products availability orders shipments shipping-profiles",
    );
  });

  it("deinstallierte App → neu verbinden", async () => {
    const { fn } = fakeFetch(() => json({}, 404));
    await expect(ottoInstallationToken(config(fn), "dev", "inst")).rejects.toBeInstanceOf(
      OttoAuthError,
    );
  });
});

describe("OTTO-Produkte", () => {
  it("baut eine Variante für Products V5", () => {
    const body = ottoProductBody(product());
    expect(body).toMatchObject({
      productReference: "abc123",
      sku: "KAFFEE-500",
      ean: "4006381333931",
      productDescription: {
        category: "Kaffee",
        brandId: "BRAND1",
        productLine: "Kaffee Hausmischung",
        description: "<p>Kräftig &amp; mild.</p><p>Frisch &lt;geröstet&gt;.</p>",
        productUrl: "https://shop.test/produkt/kaffee",
        attributes: [{ name: "Röstgrad", values: ["mittel"] }],
      },
      mediaAssets: [{ type: "IMAGE", location: "https://shop.test/media/a-1600.jpg" }],
      pricing: { standardPrice: { amount: 12.9, currency: "EUR" }, vat: "REDUCED" },
      compliance: {
        productSafety: {
          addresses: [
            {
              name: "Rösterei Nord GmbH",
              regionCode: "DE",
              email: "info@roesterei.test",
              roles: ["DISTRIBUTOR"],
            },
          ],
        },
      },
    });
  });

  it("Hersteller getrennt, gleiche Firma mit beiden Rollen, Lebensmittel mit Unternehmer", () => {
    const maker = { ...distributor, name: "Bohnen AG", address: "Weg 2, Bremen" };
    expect(ottoCompliance({ distributor, manufacturer: maker, food: false })).toMatchObject({
      productSafety: {
        addresses: [{ roles: ["DISTRIBUTOR"] }, { name: "Bohnen AG", roles: ["MANUFACTURER"] }],
      },
    });
    expect(
      ottoCompliance({
        distributor: { ...distributor, role: "MANUFACTURER" },
        manufacturer: null,
        food: false,
      }),
    ).toMatchObject({ productSafety: { addresses: [{ roles: ["DISTRIBUTOR", "MANUFACTURER"] }] } });
    expect(ottoCompliance({ distributor, manufacturer: maker, food: true })).toEqual({
      foodInformation: {
        addresses: [
          expect.objectContaining({
            name: "Rösterei Nord GmbH",
            roles: ["FOOD_BUSINESS_OPERATOR"],
          }),
        ],
      },
    });
  });

  it("nennt, was vor dem Übertragen fehlt", () => {
    expect(ottoProductProblems(product())).toEqual([]);
    expect(
      ottoProductProblems(
        product({ ean: "2000000000001", brandId: "", imageUrls: [], distributor: null }),
      ),
    ).toEqual([
      "EANs, die mit 2 beginnen (Hausnummern), nimmt OTTO nicht an.",
      "Bitte die Marke aus OTTOs Markenliste wählen.",
      "OTTO braucht mindestens ein Bild.",
      "Für die Produktsicherheit fehlen Name und Anschrift des Händlers (Einstellungen → Marktplätze → OTTO).",
    ]);
    expect(ottoProductProblems(product({ ean: null }))[0]).toBe(
      "OTTO verlangt eine EAN je Variante.",
    );
  });

  it("Steuersatz, Beschreibung, Suche", () => {
    expect([ottoVat(19), ottoVat(7), ottoVat(0)]).toEqual(["FULL", "REDUCED", "FREE"]);
    expect(ottoDescriptionHtml("")).toBe("");
    const names = ["Kaffeemühle", "Espresso", "Kaffee", "Eiskaffee"];
    expect(ottoSearch(names, (n) => n, "kaffee")).toEqual(["Kaffeemühle", "Kaffee", "Eiskaffee"]);
    expect(ottoSearch(names, (n) => n, " ")).toEqual([]);
  });

  it("überträgt asynchron und liest Fehler je SKU", async () => {
    const { fn, calls } = fakeFetch((url) => {
      if (url.pathname === "/v5/products")
        return json(
          {
            state: "pending",
            links: [{ rel: "self", href: "/v5/products/update-tasks/task-1" }],
          },
          202,
        );
      if (url.pathname === "/v5/products/update-tasks/task-1")
        return json({ state: "done", failed: 1, succeeded: 1 });
      return json({
        results: [
          {
            variation: "KAFFEE-500",
            errors: [{ title: "Bild zu klein", jsonPath: "mediaAssets[0]" }],
          },
        ],
      });
    });
    const c = { config: config(fn), token: "t" };
    expect(await ottoUploadProducts(c, [ottoProductBody(product())])).toEqual({
      id: "task-1",
      state: "pending",
      failed: 0,
    });
    expect(Array.isArray(JSON.parse(String(calls[0]!.init.body)))).toBe(true);
    const result = await ottoTaskResult(c, "task-1");
    expect(result.state).toBe("done");
    expect(result.failed.get("KAFFEE-500")).toBe("Bild zu klein (mediaAssets[0])");
  });

  it("liest eine Kategorie mit Merkmalen und erkennt Lebensmittel", async () => {
    const { fn, calls } = fakeFetch(() =>
      json({
        categoryGroups: [
          {
            categoryGroup: "Kaffee & Tee",
            categories: ["Kaffee", "Tee"],
            variationThemes: ["Inhalt"],
            attributes: [
              { name: "Röstgrad", relevance: "HIGH", allowedValues: ["hell", "mittel"] },
              { name: "Herkunft" },
            ],
            additionalRequirements: [
              { name: "Lebensmittel", jsonPath: "$.compliance.foodInformation" },
            ],
          },
        ],
      }),
    );
    const category = await ottoCategory({ config: config(fn), token: "t" }, "Kaffee");
    expect(calls[0]!.url.searchParams.get("category")).toBe("Kaffee");
    expect(category).toMatchObject({
      group: "Kaffee & Tee",
      food: true,
      variationThemes: ["Inhalt"],
      attributes: [
        { name: "Röstgrad", relevance: "HIGH", allowedValues: ["hell", "mittel"] },
        { name: "Herkunft", relevance: "", allowedValues: [] },
      ],
    });
  });

  it("Bestand: bei 207 bekommen die abgelehnten SKUs den Fehler", async () => {
    const { fn, calls } = fakeFetch(() =>
      json(
        {
          results: [{ sku: "A", quantity: 3 }],
          errors: [{ code: 404, detail: "SKU unbekannt", title: "Not found" }],
        },
        207,
      ),
    );
    const failed = await ottoSetQuantities({ config: config(fn), token: "t" }, [
      { sku: "A", quantity: 3 },
      { sku: "B", quantity: -2 },
    ]);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual([
      { sku: "A", quantity: 3 },
      { sku: "B", quantity: 0 },
    ]);
    expect([...failed]).toEqual([["B", "OTTO: SKU unbekannt"]]);
  });
});

const order = (overrides: Partial<OttoOrder> = {}): OttoOrder => ({
  salesOrderId: "11111111-1111-4111-8111-111111111111",
  orderNumber: "ABCDE12345",
  orderDate: "2026-12-28T10:00:00Z",
  positionItems: [
    {
      positionItemId: "p1",
      fulfillmentStatus: "PROCESSABLE",
      itemValueGrossPrice: { amount: 12.9, currency: "EUR" },
      product: { sku: "KAFFEE-500", productTitle: "Kaffee" },
    },
    {
      positionItemId: "p2",
      fulfillmentStatus: "PROCESSABLE",
      itemValueGrossPrice: { amount: 12.9, currency: "EUR" },
      itemValueReducedGrossPrice: { amount: 10.9, currency: "EUR" },
      product: { sku: "KAFFEE-500", productTitle: "Kaffee" },
    },
    {
      positionItemId: "p3",
      fulfillmentStatus: "CANCELLED_BY_MARKETPLACE",
      itemValueGrossPrice: { amount: 5, currency: "EUR" },
      product: { sku: "TEE", productTitle: "Tee" },
    },
  ],
  deliveryAddress: {
    firstName: "Olga",
    lastName: "Otto",
    street: "Werner-Otto-Straße",
    houseNumber: "1-7",
    addition: "Haus B",
    zipCode: "22179",
    city: "Hamburg",
    countryCode: "DEU",
    email: "olga@example.test",
    phoneNumber: "040 1",
  },
  invoiceAddress: {
    firstName: "Olga",
    lastName: "Otto",
    street: "Rechnungsweg",
    houseNumber: "2",
    zipCode: "22179",
    city: "Hamburg",
    countryCode: "AUT",
    email: "pseudo@otto.test",
  },
  initialDeliveryFees: [
    { deliveryFeeAmount: { amount: 4.95, currency: "EUR" }, positionItemIds: ["p1", "p2"] },
    { deliveryFeeAmount: { amount: 2, currency: "EUR" }, positionItemIds: ["p3"] },
  ],
  ...overrides,
});

describe("OTTO-Bestellungen", () => {
  it("fasst Stücke je SKU zusammen, ohne stornierte, mit Versand und Rabatt", () => {
    expect(normalizeOttoOrder(order())).toEqual({
      orderId: "ABCDE12345",
      createdAt: new Date("2026-12-28T10:00:00Z"),
      buyer: "",
      email: "olga@example.test",
      phone: "040 1",
      shippingAddress: {
        name: "Olga Otto",
        street: "Werner-Otto-Straße 1-7",
        street2: "Haus B",
        postalCode: "22179",
        city: "Hamburg",
        country: "DE",
      },
      billingAddress: {
        name: "Olga Otto",
        street: "Rechnungsweg 2",
        postalCode: "22179",
        city: "Hamburg",
        country: "AT",
      },
      note: "",
      lines: [
        { lineItemId: "p1", sku: "KAFFEE-500", title: "Kaffee", quantity: 2, lineTotal: 2380 },
      ],
      shippingCost: 495,
    });
  });

  it("wartet auf ANNOUNCED, storniert, wenn nichts mehr aktiv ist", () => {
    expect(ottoOrderState(order())).toBe("import");
    const items = order().positionItems;
    expect(
      ottoOrderState(order({ positionItems: [{ ...items[0]!, fulfillmentStatus: "ANNOUNCED" }] })),
    ).toBe("wait");
    expect(
      ottoOrderState(
        order({ positionItems: [{ ...items[0]!, fulfillmentStatus: "CANCELLED_BY_PARTNER" }] }),
      ),
    ).toBe("cancelled");
  });

  it("holt alle Seiten über den next-Link", async () => {
    const { fn, calls } = fakeFetch((url) =>
      url.searchParams.get("nextcursor")
        ? json({ resources: [order({ orderNumber: "B" })], links: [] })
        : json({
            resources: [order({ orderNumber: "A" })],
            links: [{ rel: "next", href: "/v4/orders?nextcursor=abc" }],
          }),
    );
    const since = new Date("2026-12-28T00:00:00Z");
    const { orders } = await ottoOrdersSince({ config: config(fn), token: "t" }, since);
    expect(orders.map((o) => o.orderNumber)).toEqual(["A", "B"]);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toMatchObject({
      fromDate: since.toISOString(),
      orderColumnType: "LAST_MODIFIED_DATE",
    });
    expect(calls[1]!.url.searchParams.get("nextcursor")).toBe("abc");
  });

  it("Beträge und Länder", () => {
    expect(centsFromOtto({ amount: 19.99, currency: "EUR" })).toBe(1999);
    expect(centsFromOtto(undefined)).toBe(0);
    expect([countryFromOtto("DEU"), countryFromOtto("CHE"), countryFromOtto(undefined)]).toEqual([
      "DE",
      "CH",
      "DE",
    ]);
    expect([countryToOtto("de"), countryToOtto("AT"), countryToOtto("XX")]).toEqual([
      "DEU",
      "AUT",
      "DEU",
    ]);
  });
});

describe("OTTO-Versand", () => {
  it("wählt offene Positionen – alle oder je SKU so viele wie verschickt", () => {
    expect(ottoShipmentPositions(order(), null).map((p) => p.positionItemId)).toEqual(["p1", "p2"]);
    expect(
      ottoShipmentPositions(order(), [{ sku: "KAFFEE-500", quantity: 1 }]).map(
        (p) => p.positionItemId,
      ),
    ).toEqual(["p1"]);
    expect(() => ottoShipmentPositions(order(), [{ sku: "KAFFEE-500", quantity: 3 }])).toThrow(
      OttoError,
    );
  });

  it("meldet den Versand mit Retouren-Sendungsnummer je Position", async () => {
    const { fn, calls } = fakeFetch(() => json({ shipmentId: "s-1" }, 201));
    const id = await ottoCreateShipment(
      { config: config(fn), token: "t" },
      {
        carrier: "DHL",
        trackingNumber: "00340434161094042558",
        returnCarrier: "DHL",
        returnTrackingNumber: "RT123",
        shippedAt: new Date("2026-12-29T08:00:00Z"),
        from: { city: "Hamburg", postalCode: "20457", country: "DE" },
        positions: [{ positionItemId: "p1", salesOrderId: "so-1" }],
      },
    );
    expect(id).toBe("s-1");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      trackingKey: { carrier: "DHL", trackingNumber: "00340434161094042558" },
      shipDate: "2026-12-29T08:00:00.000Z",
      shipFromAddress: { city: "Hamburg", countryCode: "DEU", zipCode: "20457" },
      positionItems: [
        {
          positionItemId: "p1",
          salesOrderId: "so-1",
          returnTrackingKey: { carrier: "DHL", trackingNumber: "RT123" },
        },
      ],
    });
  });

  it("Versanddienste und Fehlertexte", () => {
    expect(["dhl", "hermes", "post", "other", null].map(ottoCarrier)).toEqual([
      "DHL",
      "HERMES",
      null,
      null,
      null,
    ]);
    expect(
      ottoErrorText({ errors: { title: "PROPERTY_IS_MANDATORY", jsonPath: "trackingKey" } }, 400),
    ).toBe("PROPERTY_IS_MANDATORY (trackingKey)");
    expect(ottoErrorText(null, 500)).toBe("HTTP 500");
  });
});
