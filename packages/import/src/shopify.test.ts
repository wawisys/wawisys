import { describe, expect, it } from "vitest";
import {
  getAccessToken,
  htmlToText,
  mapCustomer,
  mapProduct,
  normalizeShopDomain,
  ShopifyClient,
  ShopifyError,
  type ShopifyProduct,
} from "./shopify.js";

const product: ShopifyProduct = {
  id: "gid://shopify/Product/111",
  handle: "meersalz-grob",
  title: "Meersalz grob",
  descriptionHtml: "<p>Aus der <strong>Bretagne</strong>.</p><ul><li>500 g</li><li>1 kg</li></ul>",
  status: "ACTIVE",
  productType: "Salz",
  options: [{ name: "Größe", optionValues: [{ name: "500 g" }, { name: "1 kg" }] }],
  collections: { nodes: [{ handle: "salze", title: "Salze" }] },
  media: {
    nodes: [
      {
        id: "gid://shopify/MediaImage/9",
        alt: "Glas",
        image: { url: "https://cdn.shopify.com/a.jpg" },
      },
      {},
    ],
  },
  variantsCount: { count: 2 },
  variants: {
    nodes: [
      {
        id: "gid://shopify/ProductVariant/1",
        sku: "SALZ-500",
        barcode: "4006381333931",
        price: "6.90",
        inventoryQuantity: 12,
        selectedOptions: [{ name: "Größe", value: "500 g" }],
      },
      {
        id: "gid://shopify/ProductVariant/2",
        sku: "",
        barcode: "123",
        price: "11.50",
        inventoryQuantity: -3,
        selectedOptions: [{ name: "Größe", value: "1 kg" }],
      },
    ],
  },
};

describe("Shopify", () => {
  it("erkennt Shop-Adressen", () => {
    expect(normalizeShopDomain("nordfaden")).toBe("nordfaden.myshopify.com");
    expect(normalizeShopDomain("https://NORDFADEN.myshopify.com/admin")).toBe(
      "nordfaden.myshopify.com",
    );
    expect(normalizeShopDomain("https://admin.shopify.com/store/nordfaden/products")).toBe(
      "nordfaden.myshopify.com",
    );
    expect(normalizeShopDomain("nordfaden.example/shop!")).toBeNull();
  });

  it("macht aus HTML lesbaren Text", () => {
    expect(htmlToText(product.descriptionHtml)).toBe("Aus der Bretagne.\n- 500 g\n- 1 kg");
  });

  it("bildet Artikel ab: Handle als Slug, Steuer je Typ, Bestand nie negativ", () => {
    const mapped = mapProduct(product, {
      defaultTaxRate: 19,
      taxByType: { Salz: 7 },
      taxesIncluded: true,
    });
    expect(mapped.group.slug).toBe("meersalz-grob");
    expect(mapped.group.category).toBe("Salze");
    expect(
      mapped.group.variants.map((v) => [v.sku, v.priceGross, v.taxRate, v.stock, v.ean]),
    ).toEqual([
      ["SALZ-500", 690, 7, 12, "4006381333931"],
      ["SHOPIFY-2", 1150, 7, 0, null],
    ]);
    expect(mapped.images).toEqual([{ id: "9", url: "https://cdn.shopify.com/a.jpg", alt: "Glas" }]);
    expect(mapped.warnings).toHaveLength(2);
  });

  it("rechnet Nettopreise in Brutto um und lässt „Default Title“ weg", () => {
    const mapped = mapProduct(
      {
        ...product,
        options: [{ name: "Title", optionValues: [{ name: "Default Title" }] }],
        variants: {
          nodes: [
            {
              ...product.variants.nodes[0]!,
              price: "10.00",
              selectedOptions: [{ name: "Title", value: "Default Title" }],
            },
          ],
        },
      },
      { defaultTaxRate: 19, taxByType: {}, taxesIncluded: false },
    );
    expect(mapped.group.options).toEqual([]);
    expect(mapped.group.variants[0]).toMatchObject({ priceGross: 1190, optionValues: {} });
  });

  it("übernimmt Kunden nur mit E-Mail", () => {
    expect(
      mapCustomer({
        id: "gid://shopify/Customer/5",
        firstName: "Eva",
        lastName: "Salz",
        defaultEmailAddress: { emailAddress: "Eva@Example.com" },
        defaultPhoneNumber: null,
        defaultAddress: {
          firstName: "Eva",
          lastName: "Salz",
          company: null,
          address1: "Hafen 1",
          address2: null,
          zip: "20457",
          city: "Hamburg",
          countryCodeV2: "DE",
        },
      }),
    ).toMatchObject({
      email: "eva@example.com",
      billingAddress: { name: "Eva Salz", street: "Hafen 1", postalCode: "20457", country: "DE" },
    });
    expect(
      mapCustomer({
        id: "x",
        firstName: null,
        lastName: null,
        defaultEmailAddress: null,
        defaultPhoneNumber: null,
        defaultAddress: null,
      }),
    ).toBeNull();
  });

  it("holt ein Token per Client Credentials und meldet fremde Organisationen verständlich", async () => {
    const ok = (async () =>
      new Response(JSON.stringify({ access_token: "tok", expires_in: 86399 }))) as typeof fetch;
    expect(
      await getAccessToken(
        "s.myshopify.com",
        { kind: "client", clientId: "a", clientSecret: "b" },
        ok,
      ),
    ).toBe("tok");
    const denied = (async () =>
      new Response(JSON.stringify({ error: "shop_not_permitted" }), {
        status: 400,
      })) as typeof fetch;
    await expect(
      getAccessToken(
        "s.myshopify.com",
        { kind: "client", clientId: "a", clientSecret: "b" },
        denied,
      ),
    ).rejects.toThrow(/dieselben Organisation|derselben Organisation/);
  });

  it("wartet bei Drosselung und blättert durch alle Seiten", async () => {
    let calls = 0;
    const fake = (async (_url: string, init: RequestInit) => {
      calls++;
      if (calls === 1)
        return new Response(
          JSON.stringify({ errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] }),
        );
      const { variables } = JSON.parse(String(init.body)) as {
        variables: { cursor: string | null };
      };
      const last = variables.cursor === "c1";
      return new Response(
        JSON.stringify({
          data: {
            products: {
              pageInfo: { hasNextPage: !last, endCursor: last ? null : "c1" },
              nodes: [{ ...product, id: `gid://shopify/Product/${calls}` }],
            },
          },
        }),
      );
    }) as unknown as typeof fetch;
    const client = new ShopifyClient("s.myshopify.com", "tok", fake, async () => {});
    const ids: string[] = [];
    for await (const page of client.products()) ids.push(...page.map((p) => p.id));
    expect(ids).toEqual(["gid://shopify/Product/2", "gid://shopify/Product/3"]);
    const forbidden = new ShopifyClient(
      "s.myshopify.com",
      "tok",
      (async () => new Response("", { status: 401 })) as typeof fetch,
    );
    await expect(forbidden.shopInfo()).rejects.toBeInstanceOf(ShopifyError);
  });
});
