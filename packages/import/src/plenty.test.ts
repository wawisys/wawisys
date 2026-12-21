import { describe, expect, it } from "vitest";
import {
  mapPlentyContact,
  mapPlentyProduct,
  normalizePlentyUrl,
  PlentyClient,
  PlentyError,
  type PlentyArticle,
  type PlentyContext,
} from "./plenty.js";

const context: PlentyContext = {
  vat: new Map([
    [0, 19],
    [1, 7],
    [2, 10.7],
  ]),
  salesPriceId: 1,
  attributes: new Map([[5, { name: "Körnung", position: 1 }]]),
  values: new Map([
    [51, "fein"],
    [52, "grob"],
  ]),
  categories: new Map([[9, { name: "Meersalz", path: "/salz/meersalz" }]]),
  stock: new Map([
    [101, 4],
    [102, 7.9],
  ]),
};

const article: PlentyArticle = {
  item: {
    id: 77,
    itemImages: [{ id: 1, position: 0, url: "https://cdn02.plentymarkets.com/x/1.jpg" }],
  },
  text: {
    lang: "de",
    name: "Fleur de Sel",
    description: "<p>Handgeschöpft</p>",
    urlPath: "salz/fleur-de-sel",
  },
  variations: [
    {
      id: 100,
      itemId: 77,
      isMain: true,
      isActive: true,
      number: "FDS",
      vatId: 1,
      variationSalesPrices: [{ salesPriceId: 1, price: 8.9 }],
      variationDefaultCategory: [{ branchId: 9 }],
    },
    {
      id: 101,
      itemId: 77,
      isMain: false,
      isActive: true,
      number: "FDS-F",
      vatId: 1,
      variationSalesPrices: [
        { salesPriceId: 2, price: 99 },
        { salesPriceId: 1, price: "9.50" },
      ],
      variationBarcodes: [{ barcodeId: 1, code: "4006381333931" }],
      variationAttributeValues: [{ attributeId: 5, valueId: 51 }],
      images: [{ id: 2, url: "https://cdn02.plentymarkets.com/x/2.jpg" }],
    },
    {
      id: 102,
      itemId: 77,
      isMain: false,
      isActive: false,
      number: "FDS-G",
      vatId: 2,
      variationBarcodes: [{ barcodeId: 1, code: "123" }],
      variationAttributeValues: [{ attributeId: 5, valueId: 52 }],
    },
  ],
};

describe("plentyONE", () => {
  it("Adresse ohne /rest und nur https", () => {
    expect(normalizePlentyUrl("p12345.my.plentysystems.com/rest")).toBe(
      "https://p12345.my.plentysystems.com",
    );
    expect(normalizePlentyUrl("http://shop.de")).toBeNull();
  });

  it("Varianten aus Attributen, Bruttopreis, Bestand, alte Shop-Adressen", () => {
    const mapped = mapPlentyProduct(article, context, 19)!;
    expect(mapped.group).toMatchObject({
      key: "77",
      title: "Fleur de Sel",
      description: "Handgeschöpft",
      category: "Meersalz",
      active: true,
      options: [{ name: "Körnung", values: ["fein", "grob"] }],
    });
    expect(
      mapped.group.variants.map((v) => [v.sku, v.priceGross, v.taxRate, v.stock, v.ean]),
    ).toEqual([
      ["FDS-F", 950, 7, 4, "4006381333931"],
      ["FDS-G", 890, 19, 7, null], // Preis der Hauptvariation, 10,7 % → Standard
    ]);
    expect(mapped.warnings.join(" ")).toContain("10.7");
    expect(mapped.images.map((i) => [i.id, i.variantSku])).toEqual([
      ["1", undefined],
      ["2", "FDS-F"],
    ]);
    expect(mapped.oldPaths).toEqual([
      "/salz/fleur-de-sel_77",
      "/salz/fleur-de-sel_77_100",
      "/salz/fleur-de-sel_77_101",
      "/salz/fleur-de-sel_77_102",
      "/salz/fleur-de-sel/a-77",
      "/a-77",
    ]);
    expect(mapped.categoryOldPaths).toEqual(["/salz/meersalz"]);
  });

  it("Artikel ohne Attribute ist ein einfacher Artikel; ein reines Bundle wird Set", () => {
    const single = mapPlentyProduct(
      { ...article, variations: [article.variations[0]!] },
      context,
      19,
    )!;
    expect(single.group.options).toEqual([]);
    expect(single.group.variants[0]).toMatchObject({ sku: "FDS", priceGross: 890, stock: 0 });
    expect(single.variantRefs).toEqual({ [String(article.variations[0]!.id)]: "FDS" });
    expect(single.setComponents).toBeUndefined();
    const set = mapPlentyProduct(
      {
        ...article,
        variations: [
          {
            ...article.variations[0]!,
            bundleType: "bundle",
            variationBundles: [
              { componentVariationId: 501, componentQuantity: 2 },
              { componentVariationId: 502, componentQuantity: "1" },
            ],
          },
        ],
      },
      context,
      19,
    )!;
    expect(set.setComponents).toEqual([
      { ref: "501", quantity: 2 },
      { ref: "502", quantity: 1 },
    ]);
    expect(set.group.variants[0]!.stock).toBeNull();
    // Bestandteil eines Bundles ist normale Ware
    const part = mapPlentyProduct(
      { ...article, variations: [{ ...article.variations[0]!, bundleType: "bundle_item" }] },
      context,
      19,
    )!;
    expect(part.group.variants[0]!.sku).toBe("FDS");
  });

  it("Kontakt mit Rechnungs- und Lieferadresse", () => {
    const customer = mapPlentyContact(
      {
        id: 1,
        number: "K1",
        email: "Max@Example.de",
        firstName: "Max",
        lastName: "Muster",
        addresses: [
          {
            id: 1,
            name1: "Salz AG",
            name2: "Max",
            name3: "Muster",
            address1: "Sole",
            address2: "7",
            postalCode: "83435",
            town: "Bad Reichenhall",
            countryId: 1,
            pivot: { typeId: 1 },
          },
          {
            id: 2,
            name2: "Max",
            name3: "Muster",
            address1: "Lager",
            address2: "1",
            postalCode: "10115",
            town: "Berlin",
            countryId: 2,
            pivot: { typeId: 2 },
          },
        ],
      },
      new Map([
        [1, "DE"],
        [2, "AT"],
      ]),
    );
    expect(customer).toMatchObject({
      email: "max@example.de",
      company: "Salz AG",
      billingAddress: { name: "Max Muster", company: "Salz AG", street: "Sole 7", country: "DE" },
      shippingAddress: { street: "Lager 1", city: "Berlin", country: "AT" },
    });
    expect(mapPlentyContact({ id: 2 }, new Map())).toBeNull();
  });

  it("Client: Anmeldung, neue Anmeldung bei 401, Warten am Limit, Seiten bis isLastPage", async () => {
    let logins = 0;
    let expired = true;
    const slept: number[] = [];
    const fake = (async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/rest/login") {
        logins++;
        return Response.json({ access_token: `t${logins}`, expires_in: 86400 });
      }
      if (expired) {
        expired = false;
        return new Response("", { status: 401 });
      }
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer t2");
      const page = Number(url.searchParams.get("page"));
      return Response.json(
        { page, isLastPage: page === 2, totalsCount: 2, entries: [{ id: page }] },
        { headers: { "X-Plenty-Route-Calls-Left": "1", "X-Plenty-Route-Decay": "3" } },
      );
    }) as typeof fetch;
    const client = new PlentyClient(
      "https://p1.my.plentysystems.com",
      { username: "rest", password: "x" },
      fake,
      async (ms) => {
        slept.push(ms);
      },
    );
    const pages = [];
    for await (const page of client.pages<{ id: number }>("items")) pages.push(page);
    expect(pages).toEqual([[{ id: 1 }], [{ id: 2 }]]);
    expect(logins).toBe(2);
    expect(slept).toEqual([3000, 3000]);

    const wrong = new PlentyClient(
      "https://p1.my.plentysystems.com",
      { username: "rest", password: "falsch" },
      (async () => new Response("", { status: 401 })) as typeof fetch,
    );
    await expect(wrong.info()).rejects.toThrow(PlentyError);
  });
});
