import { describe, expect, it } from "vitest";
import {
  mapWooCustomer,
  mapWooProduct,
  normalizeWooUrl,
  permalinkPath,
  WooClient,
  WooError,
  type WooProduct,
  type WooVariation,
} from "./woocommerce.js";

const base: WooProduct = {
  id: 10,
  name: "Nordfaden fein",
  slug: "nordfaden-fein",
  permalink: "https://nordfaden.example/produkt/nordfaden-fein/",
  type: "simple",
  status: "publish",
  description: "<p>Fein <em>gemahlen</em>.</p>",
  short_description: "",
  sku: "UF-1",
  price: "5.90",
  tax_class: "reduced-rate",
  manage_stock: true,
  stock_quantity: 40,
  stock_status: "instock",
  global_unique_id: "4006381333931",
  categories: [{ id: 3, name: "Speisesalz", slug: "speisesalz" }],
  images: [{ id: 501, src: "https://nordfaden.example/wp-content/uploads/a.jpg", alt: "Glas" }],
  attributes: [],
};
const opts = {
  defaultTaxRate: 19,
  taxByType: { "reduced-rate": 7, standard: 19 },
  pricesIncludeTax: true,
};

describe("WooCommerce", () => {
  it("normalisiert die Shop-Adresse, nur https", () => {
    expect(normalizeWooUrl("nordfaden.example")).toBe("https://nordfaden.example");
    expect(normalizeWooUrl("https://www.nordfaden.example/shop/")).toBe(
      "https://www.nordfaden.example",
    );
    expect(normalizeWooUrl("http://nordfaden.example")).toBeNull();
    expect(normalizeWooUrl("localhost")).toBeNull();
    expect(permalinkPath("https://nordfaden.example/produkt/nordfaden-fein/")).toBe(
      "/produkt/nordfaden-fein",
    );
  });

  it("bildet einfache Artikel ab: Steuerklasse, EAN, alter Pfad", () => {
    const m = mapWooProduct(base, [], opts);
    expect(m.group.slug).toBe("nordfaden-fein");
    expect(m.group.description).toBe("Fein gemahlen.");
    expect(m.group.variants).toEqual([
      expect.objectContaining({
        sku: "UF-1",
        priceGross: 590,
        taxRate: 7,
        stock: 40,
        ean: "4006381333931",
        optionValues: {},
      }),
    ]);
    expect(m.oldPaths).toEqual(["/produkt/nordfaden-fein"]);
    expect(m.categorySlug).toBe("speisesalz");
    expect(m.warnings).toEqual([]);
  });

  it("variable Artikel: Merkmale, Variantenbilder, Bestand vom Elternartikel, beliebige Werte übersprungen", () => {
    const product: WooProduct = {
      ...base,
      id: 20,
      type: "variable",
      sku: "",
      tax_class: "",
      attributes: [
        { name: "Größe", variation: true, options: ["250 g", "1 kg"] },
        { name: "Herkunft", variation: false, options: ["Himalaya"] },
      ],
    };
    const variations: WooVariation[] = [
      {
        id: 21,
        sku: "UF-250",
        price: "4.90",
        status: "publish",
        tax_class: "parent",
        manage_stock: true,
        stock_quantity: -5,
        attributes: [{ name: "Größe", option: "250 g" }],
        image: { id: 777, src: "https://nordfaden.example/wp-content/uploads/b.jpg", alt: "" },
      },
      {
        id: 22,
        sku: "",
        price: "12.90",
        status: "publish",
        tax_class: "parent",
        manage_stock: "parent",
        stock_quantity: null,
        attributes: [{ name: "Größe", option: "1 kg" }],
        image: null,
      },
      {
        id: 23,
        sku: "UF-ANY",
        price: "1.00",
        status: "publish",
        tax_class: "",
        manage_stock: false,
        stock_quantity: null,
        attributes: [{ name: "Größe", option: "" }],
        image: null,
      },
    ];
    const m = mapWooProduct(product, variations, { ...opts, pricesIncludeTax: false });
    expect(m.group.options).toEqual([{ name: "Größe", values: ["250 g", "1 kg"] }]);
    expect(
      m.group.variants.map((v) => [v.sku, v.priceGross, v.taxRate, v.stock, v.optionValues]),
    ).toEqual([
      ["UF-250", 583, 19, 0, { Größe: "250 g" }],
      ["WOO-22", 1535, 19, 40, { Größe: "1 kg" }],
    ]);
    expect(m.images.map((i) => [i.id, i.variantSku])).toEqual([
      ["501", undefined],
      ["777", "UF-250"],
    ]);
    expect(m.warnings.join(" ")).toMatch(/beliebige/);
  });

  it("meldet nicht geführten Bestand und übernimmt Kunden mit Rechnungsadresse", () => {
    const m = mapWooProduct({ ...base, manage_stock: false, stock_quantity: null }, [], opts);
    expect(m.group.variants[0]!.stock).toBeNull();
    expect(m.warnings.join(" ")).toMatch(/nicht geführt/);
    expect(
      mapWooCustomer({
        id: 1,
        email: "Eva@Nordfaden-Test.example",
        first_name: "Eva",
        last_name: "Salz",
        billing: {
          company: "",
          address_1: "Hafen 1",
          address_2: "",
          postcode: "20457",
          city: "Hamburg",
          country: "DE",
          phone: "040 1",
        },
      }),
    ).toMatchObject({
      email: "eva@nordfaden-test.example",
      phone: "040 1",
      billingAddress: { name: "Eva Salz", city: "Hamburg" },
    });
  });

  it("weicht bei abgelehnter Basic-Auth auf Schlüssel in der Adresse aus und blättert", async () => {
    const calls: string[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      calls.push(
        `${url.searchParams.get("page")}:${(init.headers as Record<string, string>).Authorization ? "basic" : "query"}`,
      );
      if ((init.headers as Record<string, string>).Authorization)
        return new Response("", { status: 401 });
      const page = Number(url.searchParams.get("page"));
      return new Response(JSON.stringify([{ ...base, id: page }]), {
        headers: { "x-wp-totalpages": "2", "x-wp-total": "2" },
      });
    }) as unknown as typeof fetch;
    const client = new WooClient(
      "https://nordfaden.example",
      { consumerKey: "ck_a", consumerSecret: "cs_b" },
      fake,
    );
    const ids: number[] = [];
    for await (const page of client.products()) ids.push(...page.map((p) => p.id));
    expect(ids).toEqual([1, 2]);
    expect(calls).toEqual(["1:basic", "1:query", "2:basic", "2:query"]);
    const denied = new WooClient(
      "https://x.de",
      { consumerKey: "a", consumerSecret: "b" },
      (async () => new Response("", { status: 401 })) as unknown as typeof fetch,
    );
    await expect(denied.get("products")).rejects.toBeInstanceOf(WooError);
  });
});
