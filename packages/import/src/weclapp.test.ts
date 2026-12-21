import { describe, expect, it } from "vitest";
import {
  mapWeclappCustomer,
  mapWeclappProducts,
  normalizeWeclappUrl,
  WeclappClient,
  WeclappError,
  type WeclappArticle,
  type WeclappContext,
} from "./weclapp.js";

const NOW = Date.UTC(2026, 9, 26);
const context: WeclappContext = {
  currencyId: "eur",
  channel: "NET1",
  categories: new Map([["cat1", "Gewürze"]]),
  attributes: new Map([
    ["o1", { attribute: "Größe", option: "250 g", position: 0 }],
    ["o2", { attribute: "Größe", option: "500 g", position: 0 }],
  ]),
  taxRates: new Map([
    ["STANDARD", 19],
    ["REDUCED", 7],
  ]),
  stock: new Map([
    ["a1", 12.5],
    ["a2", -3],
  ]),
};
const imageUrl = (a: string, i: string) => `https://firma.weclapp.com/img/${a}/${i}`;

const salt = (id: string, number: string, net: string): WeclappArticle => ({
  id,
  articleNumber: number,
  name: `Salz ${number}`,
  description: "<p>Fein <b>gemahlen</b></p>",
  ean: "4006381333931",
  active: true,
  articleType: "STORABLE",
  articleCategoryId: "cat1",
  taxRateType: "REDUCED",
  articlePrices: [
    { price: "99", salesChannel: "NET1", customerId: "k1", currencyId: "eur" },
    { price: "50", salesChannel: "NET1", priceScaleValue: "10", currencyId: "eur" },
    { price: "1", salesChannel: "NET1", endDate: NOW - 1, currencyId: "eur" },
    { price: net, salesChannel: "NET1", currencyId: "eur" },
  ],
  articleImages: [
    { id: "i2", mainImage: false },
    { id: "i1", mainImage: true },
  ],
});

describe("weclapp", () => {
  it("Adresse aus Firmenname oder URL", () => {
    expect(normalizeWeclappUrl("Nordfaden")).toBe("https://nordfaden.weclapp.com");
    expect(normalizeWeclappUrl("https://nordfaden.weclapp.com/webapp/")).toBe(
      "https://nordfaden.weclapp.com",
    );
    expect(normalizeWeclappUrl("evil.com/x")).toBeNull();
  });

  it("Einzelartikel: Nettopreis aus NET1 mit Steuer, ohne Kunden-, Staffel- und alte Preise", () => {
    const mapped = mapWeclappProducts(
      [salt("a1", "S-1", "4.50")],
      context,
      {
        defaultTaxRate: 19,
        imageUrl,
      },
      undefined,
      NOW,
    );
    expect(mapped.group).toMatchObject({
      key: "a1",
      title: "Salz S-1",
      description: "Fein gemahlen",
      category: "Gewürze",
      active: true,
      options: [],
    });
    expect(mapped.group.variants[0]).toMatchObject({
      sku: "S-1",
      priceGross: 482, // 4,50 € + 7 %
      taxRate: 7,
      stock: 12,
    });
    expect(mapped.images.map((i) => i.id)).toEqual(["i1", "i2"]);
    expect(mapped.oldPaths).toEqual([]);
  });

  it("Bruttokanal hat Vorrang", () => {
    const a = salt("a1", "S-1", "4.50");
    a.articlePrices!.push({ price: "4.99", salesChannel: "GROSS1", currencyId: "eur" });
    const mapped = mapWeclappProducts(
      [a],
      context,
      { defaultTaxRate: 19, imageUrl },
      undefined,
      NOW,
    );
    expect(mapped.group.variants[0]!.priceGross).toBe(499);
  });

  it("Verkaufsstückliste wird Set ohne eigenen Bestand", () => {
    const set: WeclappArticle = {
      ...salt("a1", "SET-1", "9.00"),
      articleType: "SALES_BILL_OF_MATERIAL",
      salesBillOfMaterialItems: [
        { articleId: "a7", quantity: "2" },
        { articleId: "a8", quantity: 1 },
        { quantity: 1 },
      ],
    };
    const mapped = mapWeclappProducts(
      [set],
      context,
      { defaultTaxRate: 19, imageUrl },
      undefined,
      NOW,
    );
    expect(mapped.setComponents).toEqual([
      { ref: "a7", quantity: 2 },
      { ref: "a8", quantity: 1 },
    ]);
    expect(mapped.group.variants[0]!.stock).toBeNull();
    expect(mapped.variantRefs).toEqual({ a1: "SET-1" });
    const plain = mapWeclappProducts(
      [salt("a2", "S-2", "1.00")],
      context,
      { defaultTaxRate: 19, imageUrl },
      undefined,
      NOW,
    );
    expect(plain.setComponents).toBeUndefined();
    expect(plain.variantRefs).toEqual({ a2: "S-2" });
  });

  it("Variantenartikel wird ein Artikel mit Merkmal", () => {
    const mapped = mapWeclappProducts(
      [salt("a1", "S-250", "3.00"), salt("a2", "S-500", "5.00")],
      context,
      { defaultTaxRate: 19, imageUrl },
      {
        id: "v1",
        primaryArticleId: "a1",
        variantArticleName: "Steinsalz",
        variantArticleNumber: "S",
        variants: [
          { articleId: "a2", positionNumber: 2, attributeOptions: [{ id: "o2" }] },
          { articleId: "a1", positionNumber: 1, attributeOptions: [{ id: "o1" }] },
        ],
      },
      NOW,
    );
    expect(mapped.group.key).toBe("vv1");
    expect(mapped.group.title).toBe("Steinsalz");
    expect(mapped.group.options).toEqual([{ name: "Größe", values: ["250 g", "500 g"] }]);
    expect(mapped.group.variants.map((v) => [v.sku, v.optionValues, v.stock])).toEqual([
      ["S-250", { Größe: "250 g" }, 12],
      ["S-500", { Größe: "500 g" }, 0],
    ]);
    expect(mapped.images.find((i) => i.variantSku === "S-500")).toBeTruthy();
  });

  it("Kunde mit Rechnungs- und Lieferadresse", () => {
    const customer = mapWeclappCustomer({
      id: "p1",
      customerNumber: "K-7",
      partyType: "PERSON",
      firstName: "Erika",
      lastName: "Muster",
      email: " Erika@Example.de ",
      invoiceAddressId: "ad1",
      deliveryAddressId: "ad2",
      addresses: [
        { id: "ad1", street1: "Hauptstr. 1", zipcode: "10115", city: "Berlin", countryCode: "DE" },
        { id: "ad2", street1: "Lager 5", zipcode: "20095", city: "Hamburg", countryCode: "DE" },
      ],
    });
    expect(customer).toMatchObject({
      email: "erika@example.de",
      billingAddress: { name: "Erika Muster", street: "Hauptstr. 1", city: "Berlin" },
      shippingAddress: { street: "Lager 5", city: "Hamburg" },
      note: "Aus weclapp übernommen (Kundennummer K-7)",
    });
    expect(mapWeclappCustomer({ id: "p2" })).toBeNull();
  });

  it("Client: Token im Header, Seiten bis zur letzten, 429 wird wiederholt, 401 verständlich", async () => {
    const calls: string[] = [];
    let throttled = false;
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push(`${url.pathname.replace("/webapp/api/v2/", "")}?${url.searchParams}`);
      expect((init?.headers as Record<string, string>).AuthenticationToken).toBe("tok");
      if (!throttled) {
        throttled = true;
        return new Response("", { status: 429 });
      }
      const page = Number(url.searchParams.get("page"));
      const result =
        page === 1 ? Array.from({ length: 100 }, (_, i) => ({ id: `p${i}` })) : [{ id: "last" }];
      return Response.json({ result });
    }) as typeof fetch;
    const client = new WeclappClient(
      "https://x.weclapp.com",
      { token: "tok" },
      fake,
      async () => {},
    );
    const seen: number[] = [];
    for await (const page of client.customers()) seen.push(page.length);
    expect(seen).toEqual([100, 1]);
    expect(calls[0]).toContain("customer-eq=true");

    const denied = new WeclappClient(
      "https://x.weclapp.com",
      { token: "bad" },
      (async () => new Response("", { status: 401 })) as typeof fetch,
    );
    await expect(denied.info()).rejects.toThrow(WeclappError);
  });
});
