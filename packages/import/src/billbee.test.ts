import { describe, expect, it } from "vitest";
import {
  BillbeeClient,
  BillbeeError,
  mapBillbeeCustomer,
  mapBillbeeProduct,
  type BillbeeProduct,
} from "./billbee.js";

const product: BillbeeProduct = {
  Id: 42,
  SKU: "SALZ-1",
  EAN: "4006381333931",
  Title: [
    { Text: "Rock salt", LanguageCode: "EN" },
    { Text: "Steinsalz", LanguageCode: "DE" },
  ],
  Description: [{ Text: "<p>Aus den <b>Alpen</b></p>", LanguageCode: "DE" }],
  ShortDescription: null,
  Price: 4.95,
  VatIndex: 2,
  Vat1Rate: 19,
  Vat2Rate: 7,
  StockCurrent: 11.6,
  Images: [
    { Id: 2, Url: "https://cdn.shopify.com/b.jpg", Position: 2, IsDefault: false },
    { Id: 1, Url: "https://cdn.shopify.com/a.jpg", Position: 1, IsDefault: true },
  ],
  Category1: { Id: 1, Name: "Salz" },
  Type: 1,
  IsDeactivated: false,
};

describe("Billbee", () => {
  it("Artikel: deutscher Titel, Bruttopreis, ermäßigte Steuer, Bestand, Standardbild zuerst", () => {
    const mapped = mapBillbeeProduct(product, 19)!;
    expect(mapped.group).toMatchObject({
      key: "42",
      title: "Steinsalz",
      description: "Aus den Alpen",
      category: "Salz",
      active: true,
    });
    expect(mapped.group.variants[0]).toMatchObject({
      sku: "SALZ-1",
      ean: "4006381333931",
      priceGross: 495,
      taxRate: 7,
      stock: 11,
    });
    expect(mapped.images.map((i) => i.id)).toEqual(["1", "2"]);
  });

  it("ohne SKU eine eigene; Stückliste wird Set ohne eigenen Bestand", () => {
    expect(mapBillbeeProduct({ ...product, SKU: "" }, 19)!.group.variants[0]!.sku).toBe("BB-42");
    const set = mapBillbeeProduct(
      {
        ...product,
        Type: 2,
        BillOfMaterial: [
          { ArticleId: 7, Amount: 2 },
          { ArticleId: 8, Amount: 1 },
          { ArticleId: null, Amount: 1 },
        ],
      },
      19,
    )!;
    expect(set.setComponents).toEqual([
      { ref: "7", quantity: 2 },
      { ref: "8", quantity: 1 },
    ]);
    expect(set.group.variants[0]!.stock).toBeNull();
    expect(set.variantRefs).toEqual({ "42": set.group.variants[0]!.sku });
    expect(mapBillbeeProduct(product, 19)!.setComponents).toBeUndefined();
  });

  it("Kunde mit Adressen", () => {
    const customer = mapBillbeeCustomer(
      { Id: 1, Number: 7, Name: "Erika Muster", Email: "ERIKA@x.de", Tel1: null },
      [
        {
          Id: 1,
          CustomerId: 1,
          AddressType: 2,
          Company: null,
          FirstName: "Erika",
          LastName: "Muster",
          Street: "Lagerweg",
          Housenumber: "2",
          AddressAddition: null,
          Zip: "20095",
          City: "Hamburg",
          CountryCode: "de",
          Tel1: null,
        },
        {
          Id: 2,
          CustomerId: 1,
          AddressType: 1,
          Company: "Muster KG",
          FirstName: "Erika",
          LastName: "Muster",
          Street: "Hauptstr.",
          Housenumber: "1",
          AddressAddition: "Hinterhaus",
          Zip: "10115",
          City: "Berlin",
          CountryCode: "DE",
          Tel1: "030 1",
        },
      ],
    );
    expect(customer).toMatchObject({
      email: "erika@x.de",
      company: "Muster KG",
      phone: "030 1",
      billingAddress: { street: "Hauptstr. 1", street2: "Hinterhaus", city: "Berlin" },
      shippingAddress: { street: "Lagerweg 2", city: "Hamburg", country: "DE" },
      note: "Aus Billbee übernommen (Kundennummer 7)",
    });
  });

  it("Client: Schlüssel und Basic-Auth, 2 je Sekunde je Endpunkt, 429 mit Retry-After", async () => {
    let clock = 0;
    const slept: number[] = [];
    let first = true;
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers["X-Billbee-Api-Key"]).toBe("dev-key");
      expect(headers.Authorization).toBe(`Basic ${Buffer.from("haendler:pw").toString("base64")}`);
      if (first) {
        first = false;
        return new Response("", { status: 429, headers: { "Retry-After": "2" } });
      }
      const page = Number(new URL(String(input)).searchParams.get("page"));
      return Response.json({
        Paging: { Page: page, TotalPages: 2, TotalRows: 2, PageSize: 250 },
        Data: [{ Id: page }],
      });
    }) as typeof fetch;
    const client = new BillbeeClient(
      "dev-key",
      { username: "haendler", apiPassword: "pw" },
      fake,
      "https://api.test/api/v1",
      async (ms) => {
        slept.push(ms);
        clock += ms;
      },
      () => clock,
    );
    const pages = [];
    for await (const page of client.customers()) pages.push(page);
    expect(pages).toEqual([[{ Id: 1 }], [{ Id: 2 }]]);
    expect(slept[0]).toBe(2000);
    expect(slept.slice(1).every((ms) => ms > 0 && ms <= 550)).toBe(true);

    const denied = new BillbeeClient(
      "dev-key",
      { username: "x", apiPassword: "y" },
      (async () => new Response("", { status: 401 })) as typeof fetch,
    );
    await expect(denied.info()).rejects.toThrow(BillbeeError);
  });
});
