import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  createCategory,
  getProduct,
  listProducts,
  pickProducts,
  saveProduct,
} from "./queries/catalog.js";
import { bookStock } from "./queries/stock.js";
import {
  correctStorefrontSearch,
  countStorefrontProducts,
  getStorefrontProduct,
  listingTraits,
  listStorefrontCategories,
  listStorefrontProducts,
  storefrontFacets,
  suggestStorefrontProducts,
} from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import { products, tenants, user } from "./schema/index.js";

/* Storefront-Abfragen gegen wawisys_test, als App-Rolle. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 4 },
);
const run = randomUUID().slice(0, 8);
let tenant = "";
let other = "";
let categoryId = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("sf-a");
  other = await makeTenant("sf-b");
  await withTenant(app, tenant, async (tx) => {
    categoryId = (await createCategory(tx, tenant, "Shirts")).id;
    const shirt = await saveProduct(tx, tenant, {
      title: "Shirt",
      description: "",
      categoryId,
      active: true,
      options: [{ name: "Größe", values: ["S", "M"] }],
      variants: [
        { optionValues: { Größe: "S" }, sku: `S-${run}`, ean: null, priceGross: 2000, taxRate: 19 },
        { optionValues: { Größe: "M" }, sku: `M-${run}`, ean: null, priceGross: 2500, taxRate: 19 },
      ],
    });
    const s = (await getProduct(tx, shirt))!.variants[0]!;
    await bookStock(tx, tenant, { variantId: s.id, quantity: 3, reason: "receipt" }); // nur S verfügbar
    await saveProduct(tx, tenant, {
      title: "Mütze",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `MZ-${run}`, ean: null, priceGross: 900, taxRate: 19 }],
    });
    await saveProduct(tx, tenant, {
      title: "Versteckt",
      description: "",
      categoryId,
      active: false,
      options: [],
      variants: [{ optionValues: {}, sku: `X-${run}`, ean: null, priceGross: 1, taxRate: 19 }],
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const list = (f: Parameters<typeof listStorefrontProducts>[1]) =>
  withTenant(app, tenant, (tx) => listStorefrontProducts(tx, f)).then((r) => r.map((p) => p.title));

describe("Storefront", () => {
  it("zeigt nur aktive Artikel, sortiert nach Preis", async () => {
    expect(await list({ sort: "preis-auf" })).toEqual(["Mütze", "Shirt"]);
    expect(await list({ categoryId })).toEqual(["Shirt"]);
  });

  it("Filter gelten je Variante: M ist nicht verfügbar, S schon", async () => {
    expect(await list({ options: { Größe: ["M"] } })).toEqual(["Shirt"]);
    expect(await list({ options: { Größe: ["M"] }, inStockOnly: true })).toEqual([]);
    expect(await list({ options: { Größe: ["S"] }, inStockOnly: true })).toEqual(["Shirt"]);
    expect(await list({ maxPrice: 2100, options: { Größe: ["M"] } })).toEqual([]);
  });

  it("Facetten, Kategorien und Produktseite", async () => {
    const facets = await withTenant(app, tenant, (tx) => storefrontFacets(tx, categoryId));
    expect(facets).toEqual({ options: [{ name: "Größe", values: ["S", "M"] }], maxPrice: 2500 });
    const cats = await withTenant(app, tenant, (tx) => listStorefrontCategories(tx));
    expect(cats.map((c) => [c.name, c.productCount])).toEqual([["Shirts", 1]]);
    const product = await withTenant(app, tenant, (tx) => getStorefrontProduct(tx, "shirt"));
    expect(product?.variants.map((v) => [v.sku, v.stock])).toEqual([
      [`S-${run}`, 3],
      [`M-${run}`, 0],
    ]);
    expect(await withTenant(app, tenant, (tx) => getStorefrontProduct(tx, "versteckt"))).toBeNull();
    // Vorschau aus dem Admin zeigt auch inaktive Artikel
    expect(
      (await withTenant(app, tenant, (tx) => getStorefrontProduct(tx, "versteckt", true)))?.slug,
    ).toBe("versteckt");
  });

  it("Artikel-Auswahl (Phase W): nur gewählte, in deren Reihenfolge, nur sichtbare", async () => {
    const all = await withTenant(app, tenant, (tx) => pickProducts(tx, { q: "" }));
    // Aktive zuerst, dann nach Titel
    expect(all.map((p) => [p.title, p.active])).toEqual([
      ["Mütze", true],
      ["Shirt", true],
      ["Versteckt", false],
    ]);
    const id = (title: string) => all.find((p) => p.title === title)!.id;
    expect(
      (await withTenant(app, tenant, (tx) => pickProducts(tx, { q: "müt" }))).map((p) => p.title),
    ).toEqual(["Mütze"]);
    const ids = [id("Shirt"), id("Versteckt"), id("Mütze")];
    expect(
      (await withTenant(app, tenant, (tx) => pickProducts(tx, { ids }))).map((p) => p.title),
    ).toEqual(["Shirt", "Versteckt", "Mütze"]);
    // Im Shop: inaktive fallen weg, Reihenfolge der Auswahl bleibt
    expect(await list({ ids })).toEqual(["Shirt", "Mütze"]);
    expect(await list({ ids: [] })).toEqual([]);
    // Fremde Firma: RLS
    expect(await withTenant(app, other, (tx) => pickProducts(tx, { ids }))).toEqual([]);
  });

  it("Suche: Wörter in Titel, Kategorie, SKU und EAN; Schreibweise egal", async () => {
    expect(await list({ q: "mütze" })).toEqual(["Mütze"]);
    expect(await list({ q: "MUETZE" })).toEqual(["Mütze"]);
    expect(await list({ q: "s-h-irt" })).toEqual(["Shirt"]);
    // Kategorie „Shirts“ und Titel; jedes Wort muss passen
    expect(await list({ q: "shirts" })).toEqual(["Shirt"]);
    expect(await list({ q: "shirt mütze" })).toEqual([]);
    expect(await list({ q: `mz-${run}` })).toEqual(["Mütze"]);
    // Inaktive bleiben verborgen, Platzhalter gelten wörtlich
    expect(await list({ q: "versteckt" })).toEqual([]);
    expect(await list({ q: "%" })).toEqual([]);
    // Leere Suche = alle
    expect(await list({ q: " ", sort: "name" })).toEqual(["Mütze", "Shirt"]);
    const facets = await withTenant(app, tenant, (tx) =>
      storefrontFacets(tx, undefined, false, "mütze"),
    );
    expect(facets).toEqual({ options: [], maxPrice: 900 });
  });

  it("Suche nach Herstellernummer, Modell und Suchwort; genaue Nummer zuerst", async () => {
    const shop = await makeTenant("sf-c");
    const add = (title: string, sku: string, extra: object) =>
      withTenant(app, shop, (tx) =>
        saveProduct(tx, shop, {
          title,
          description: "",
          categoryId: null,
          active: true,
          options: [],
          variants: [{ optionValues: {}, sku, ean: null, priceGross: 900, taxRate: 19 }],
          ...extra,
        }),
      );
    const find = (q: string) =>
      withTenant(app, shop, (tx) => listStorefrontProducts(tx, { q, sort: "treffer" })).then((r) =>
        r.map((p) => p.title),
      );
    try {
      await add("Akku Rasenfreund 310", "RT-1", {
        partNumbers: ["577 86 46-03", "588 14 64-01"],
        fitsModels: ["RF-310"],
        searchKeywords: "Batterie",
      });
      await add("Akku Rasenfreund 420", "RT-2", { partNumbers: ["577 86 46-0355"] });
      await add("Messer 5778", "RT-3", {});
      for (const q of ["577 86 46-03", "5778646-03", "577864603", "577.86.46.03"])
        expect(await find(q)).toEqual(["Akku Rasenfreund 310", "Akku Rasenfreund 420"]);
      expect(await find("Akku 577 86 46-03")).toEqual([
        "Akku Rasenfreund 310",
        "Akku Rasenfreund 420",
      ]);
      expect(await find("5881464")).toEqual(["Akku Rasenfreund 310"]);
      expect(await find("rf310")).toEqual(["Akku Rasenfreund 310"]);
      // Gleicher Rang: das kürzere, also genauere Modell zuerst
      await add("Messer 5778 Max Ultra", "RT-4", {});
      expect(await find("messer 5778")).toEqual(["Messer 5778", "Messer 5778 Max Ultra"]);
      expect(await find("batterie rasenfreund")).toEqual(["Akku Rasenfreund 310"]);
      expect(await find("577 86 46-99")).toEqual([]);
      // Zu kurz für die Suche mitten in Nummern
      expect(await find("864")).toEqual([]);
      await withTenant(app, shop, async (tx) => {
        const hits = await suggestStorefrontProducts(tx, "5881464");
        expect(hits.map((h) => h.match)).toEqual(["588 14 64-01"]);
        expect(await correctStorefrontSearch(tx, "Rasenfreudn")).toBe("Rasenfreund");
        expect(await correctStorefrontSearch(tx, "577 86 46-99")).toBeNull();
        const product = await getStorefrontProduct(tx, "akku-rasenfreund-310");
        expect(product).toMatchObject({
          partNumbers: ["577 86 46-03", "588 14 64-01"],
          fitsModels: ["RF-310"],
        });
        expect((await listProducts(tx, { q: "5881464" })).map((p) => p.title)).toEqual([
          "Akku Rasenfreund 310",
        ]);
      });
      expect(
        await withTenant(app, tenant, (tx) => suggestStorefrontProducts(tx, "577864603")),
      ).toEqual([]);
    } finally {
      await owner.delete(tenants).where(sql`${tenants.id} = ${shop}`);
    }
  });

  it("Artikelliste: Merkmale und genaues Gerätemodell, auch mit Option", async () => {
    await withTenant(app, tenant, async (tx) => {
      const id = await saveProduct(tx, tenant, {
        title: "Messer für Robo 310",
        description: "",
        categoryId,
        active: true,
        options: [{ name: "Marke", values: ["Robo"] }],
        fitsModels: ["Robo 310", "967"],
        variants: [
          {
            optionValues: { Marke: "Robo" },
            sku: `RB-${run}`,
            ean: null,
            priceGross: 500,
            taxRate: 19,
          },
        ],
      });
      const options = { Marke: ["Robo"] };
      expect(await listingTraits(tx, { options })).toEqual([
        { category: { slug: "shirts", name: "Shirts" }, models: ["Robo 310", "967"] },
      ]);
      expect(await countStorefrontProducts(tx, { options, model: "Robo 310" })).toBe(1);
      expect(await countStorefrontProducts(tx, { options, model: "Robo 31" })).toBe(0);
      await tx.delete(products).where(eq(products.id, id));
    });
  });

  it("Blättern: Anzahl zählt alle Treffer, Seiten überschneiden sich nicht", async () => {
    const count = (f: Parameters<typeof countStorefrontProducts>[1]) =>
      withTenant(app, tenant, (tx) => countStorefrontProducts(tx, f));
    expect(await count({})).toBe(2);
    expect(await count({ q: "shirt", limit: 1, offset: 5 })).toBe(1);
    expect(await count({ options: { Größe: ["M"] }, inStockOnly: true })).toBe(0);
    expect(await count({ ids: [] })).toBe(0);
    const first = await list({ limit: 1 });
    const second = await list({ limit: 1, offset: 1 });
    expect([...first, ...second].sort()).toEqual(["Mütze", "Shirt"]);
    expect(await list({ limit: 1, offset: 2 })).toEqual([]);
  });

  it("anderer Shop sieht nichts", async () => {
    expect(await withTenant(app, other, (tx) => countStorefrontProducts(tx, { q: "shirt" }))).toBe(
      0,
    );
    expect(await withTenant(app, other, (tx) => listStorefrontProducts(tx))).toEqual([]);
    expect(await withTenant(app, other, (tx) => getStorefrontProduct(tx, "shirt"))).toBeNull();
  });
});
