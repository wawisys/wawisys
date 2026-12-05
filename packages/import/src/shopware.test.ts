import { describe, expect, it } from "vitest";
import {
  mapShopwareCustomer,
  mapShopwareProduct,
  ShopwareClient,
  ShopwareError,
  type ShopwareProduct,
} from "./shopware.js";

const EUR = "b7d2554b0ce847cd82f3ac9bd1c0dfca";
const parent: ShopwareProduct = {
  id: "p1",
  parentId: null,
  productNumber: "SW10001",
  ean: null,
  name: "Meersalz grob",
  description: "<p>Aus der <b>Bretagne</b></p>",
  active: true,
  stock: 0,
  price: [{ currencyId: EUR, gross: 6.9 }],
  tax: { taxRate: 7 },
  categories: [
    { name: "Salz", level: 2, seoUrls: [{ seoPathInfo: "Salz/", isDeleted: false }] },
    { name: "Meersalz", level: 3, seoUrls: [{ seoPathInfo: "Salz/Meersalz/", isDeleted: false }] },
  ],
  media: [
    { id: "m1", position: 0, media: { url: "https://media.nordfaden.example/a.jpg", alt: "Glas" } },
  ],
  seoUrls: [{ seoPathInfo: "Meersalz-grob/SW10001", isDeleted: false }],
  children: [
    {
      id: "c1",
      parentId: "p1",
      productNumber: "SW10001.1",
      ean: "4006381333931",
      name: null,
      description: null,
      active: null,
      stock: 12,
      price: null,
      tax: null,
      options: [
        { name: "500 g", group: { name: "Größe", position: 1 } },
        { name: "Glas", group: { name: "Verpackung", position: 2 } },
      ],
      media: [
        {
          id: "m2",
          position: 0,
          media: { url: "https://media.nordfaden.example/b.jpg", alt: null },
        },
      ],
      seoUrls: [{ seoPathInfo: "Meersalz-grob-500-g/SW10001.1", isDeleted: false }],
    },
    {
      id: "c2",
      parentId: "p1",
      productNumber: "SW10001.2",
      ean: "123",
      name: null,
      description: null,
      active: null,
      stock: -1,
      price: [{ currencyId: EUR, gross: 11.5 }],
      tax: null,
      options: [
        { name: "1 kg", group: { name: "Größe", position: 1 } },
        { name: "Beutel", group: { name: "Verpackung", position: 2 } },
      ],
      media: [],
      seoUrls: [{ seoPathInfo: "alt/weg", isDeleted: true }],
    },
  ],
};

describe("Shopware 6", () => {
  it("Varianten erben Preis und Steuer vom Hauptartikel; Optionen nach Gruppen", () => {
    const m = mapShopwareProduct(parent, 19);
    expect(m.group.title).toBe("Meersalz grob");
    expect(m.group.description).toBe("Aus der Bretagne");
    expect(m.group.category).toBe("Meersalz");
    expect(m.group.options).toEqual([
      { name: "Größe", values: ["500 g", "1 kg"] },
      { name: "Verpackung", values: ["Glas", "Beutel"] },
    ]);
    expect(
      m.group.variants.map((v) => [v.sku, v.priceGross, v.taxRate, v.stock, v.ean, v.optionValues]),
    ).toEqual([
      ["SW10001.1", 690, 7, 12, "4006381333931", { Größe: "500 g", Verpackung: "Glas" }],
      ["SW10001.2", 1150, 7, 0, null, { Größe: "1 kg", Verpackung: "Beutel" }],
    ]);
    expect(m.images.map((i) => [i.id, i.variantSku])).toEqual([
      ["m1", undefined],
      ["m2", "SW10001.1"],
    ]);
    expect(m.oldPaths).toEqual([
      "/Meersalz-grob/SW10001",
      "/Meersalz-grob-500-g/SW10001.1",
      "/detail/p1",
      "/detail/c1",
      "/detail/c2",
    ]);
    expect(m.categoryOldPaths).toEqual(["/Salz/Meersalz"]);
    expect(m.warnings.join(" ")).toMatch(/keine gültige EAN/);
  });

  it("Artikel ohne Varianten und Kunden", () => {
    const m = mapShopwareProduct({ ...parent, children: [], stock: 3, active: false }, 19);
    expect(m.group.active).toBe(false);
    expect(m.group.variants).toEqual([
      expect.objectContaining({ sku: "SW10001", priceGross: 690, stock: 3, optionValues: {} }),
    ]);
    expect(
      mapShopwareCustomer({
        id: "k",
        email: "Eva@Example.com",
        firstName: "Eva",
        lastName: "Salz",
        company: null,
        defaultBillingAddress: {
          company: null,
          street: "Hafen 1",
          additionalAddressLine1: null,
          zipcode: "20457",
          city: "Hamburg",
          phoneNumber: "040",
          country: { iso: "DE" },
        },
      }),
    ).toMatchObject({
      email: "eva@example.com",
      phone: "040",
      billingAddress: { postalCode: "20457" },
    });
  });

  it("holt ein Token, nutzt es weiter und blättert", async () => {
    const calls: string[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path === "/api/oauth/token")
        return new Response(JSON.stringify({ access_token: "t", expires_in: 600 }));
      const { page } = JSON.parse(String(init.body)) as { page: number };
      return new Response(
        JSON.stringify({
          total: 30,
          data: Array.from({ length: page === 1 ? 25 : 5 }, (_, i) => ({
            ...parent,
            id: `${page}-${i}`,
          })),
        }),
      );
    }) as unknown as typeof fetch;
    const client = new ShopwareClient(
      "https://nordfaden.example",
      { clientId: "a", clientSecret: "b" },
      fake,
    );
    let count = 0;
    for await (const page of client.products()) count += page.length;
    expect(count).toBe(30);
    expect(calls.filter((c) => c === "/api/oauth/token")).toHaveLength(1);
    const denied = new ShopwareClient(
      "https://x.de",
      { clientId: "a", clientSecret: "b" },
      (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch,
    );
    await expect(denied.info()).rejects.toBeInstanceOf(ShopwareError);
  });

  it("liest die Theme-Konfiguration des Verkaufskanals (Phase U)", async () => {
    const fake = (async (url: string) => {
      const path = new URL(url).pathname;
      if (path === "/api/oauth/token")
        return new Response(JSON.stringify({ access_token: "t", expires_in: 600 }));
      if (path === "/api/search/theme")
        return new Response(
          JSON.stringify({
            total: 2,
            data: [
              { id: "base", name: "Storefront", salesChannels: [] },
              { id: "own", name: "Nordfaden-Theme", salesChannels: [{ id: "sc" }] },
            ],
          }),
        );
      if (path === "/api/_action/theme/own/configuration")
        return new Response(
          JSON.stringify({ fields: { "sw-color-brand-primary": { value: "#008490" } } }),
        );
      return new Response("{}", { status: 404 });
    }) as unknown as typeof fetch;
    const client = new ShopwareClient(
      "https://nordfaden.example",
      { clientId: "a", clientSecret: "b" },
      fake,
    );
    expect(await client.themeConfiguration()).toEqual({
      name: "Nordfaden-Theme",
      fields: { "sw-color-brand-primary": { value: "#008490" } },
    });
  });
});
