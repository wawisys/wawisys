import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import {
  createCategory,
  deleteCategory,
  deleteProduct,
  getProduct,
  listProducts,
  saveProduct,
  SlugTakenError,
  setProductsActive,
  type ProductInput,
} from "./queries/catalog.js";
import {
  addProductImage,
  deleteProductImage,
  listProductImages,
  reorderProductImages,
  replaceProductImage,
  updateProductImage,
} from "./queries/images.js";
import {
  addProductVideo,
  countProductVideos,
  deleteProductVideo,
  listProductVideos,
  reorderProductMedia,
  updateProductVideo,
} from "./queries/videos.js";
import { mergeGallery } from "./catalog-rules.js";
import { findRedirect, saveRedirect } from "./queries/imports.js";
import { createTenant } from "./queries/tenants.js";
import { products, tenants, user, variants } from "./schema/index.js";

/* Artikel und Varianten gegen wawisys_test, als App-Rolle (wie rls.db.test.ts). */
const OWNER_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test";
const APP_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test";

const owner = createDb(OWNER_URL, { max: 1 });
const app = createDb(APP_URL, { max: 4 });
const run = randomUUID().slice(0, 8);
let tenantA = "";
let tenantB = "";
const users: string[] = [];

async function makeTenant(label: string): Promise<string> {
  const id = randomUUID();
  users.push(id);
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const shirt = (overrides: Partial<ProductInput> = {}): ProductInput => ({
  title: "Merino-Shirt",
  description: "",
  categoryId: null,
  active: true,
  options: [{ name: "Größe", values: ["S", "M"] }],
  variants: [
    { optionValues: { Größe: "S" }, sku: "SHIRT-S", ean: null, priceGross: 4990, taxRate: 19 },
    { optionValues: { Größe: "M" }, sku: "SHIRT-M", ean: null, priceGross: 4990, taxRate: 19 },
  ],
  ...overrides,
});

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  tenantA = await makeTenant("kat-a");
  tenantB = await makeTenant("kat-b");
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  for (const id of users) await owner.delete(user).where(eq(user.id, id));
  await owner.$client.end();
  await app.$client.end();
});

describe("Artikel", () => {
  it("legt Artikel mit Varianten an und findet sie wieder", async () => {
    const id = await withTenant(app, tenantA, (tx) => saveProduct(tx, tenantA, shirt()));
    const product = await withTenant(app, tenantA, (tx) => getProduct(tx, id));
    expect(product?.slug).toBe("merino-shirt");
    expect(product?.variants.map((v) => v.sku)).toEqual(["SHIRT-S", "SHIRT-M"]);
  });

  it("vergibt beim gleichen Titel einen neuen Slug", async () => {
    const id = await withTenant(app, tenantA, (tx) =>
      saveProduct(tx, tenantA, shirt({ variants: [{ ...shirt().variants[0]!, sku: "ZWEI" }] })),
    );
    const product = await withTenant(app, tenantA, (tx) => getProduct(tx, id));
    expect(product?.slug).toBe("merino-shirt-2");
  });

  describe("Adresse im Shop", () => {
    let n = 0;
    const single = (overrides: Partial<ProductInput>): ProductInput => ({
      ...shirt(),
      options: [],
      variants: [{ optionValues: {}, sku: `ADR-${++n}`, ean: null, priceGross: 100, taxRate: 19 }],
      ...overrides,
    });
    const slugOf = async (tx: Parameters<typeof getProduct>[0], id: string) =>
      (await getProduct(tx, id))!.slug;

    it("kürzt lange Titel erst bei 80 Zeichen und nummeriert ohne Doppelstrich", async () => {
      await withTenant(app, tenantA, async (tx) => {
        const title = "Messer passend für Gardena Sileno City 250, 9 Stück mit Schrauben";
        const id = await saveProduct(tx, tenantA, single({ title }));
        expect(await slugOf(tx, id)).toBe(
          "messer-passend-fuer-gardena-sileno-city-250-9-stueck-mit-schrauben",
        );
        const long = `${"a".repeat(74)} ${"b".repeat(20)}`;
        await saveProduct(tx, tenantA, single({ title: long }));
        const second = await slugOf(tx, await saveProduct(tx, tenantA, single({ title: long })));
        expect(second).toBe(`${"a".repeat(74)}-2`);
      });
    });

    it("vergebene Wunschadresse: Fehler mit slugExact, sonst Nummer", async () => {
      await withTenant(app, tenantA, async (tx) => {
        await saveProduct(tx, tenantA, single({ slug: "wunsch", slugExact: true }));
        const numbered = await saveProduct(tx, tenantA, single({ slug: "wunsch" }));
        expect(await slugOf(tx, numbered)).toBe("wunsch-2");
        await expect(
          saveProduct(tx, tenantA, single({ slug: "wunsch", slugExact: true })),
        ).rejects.toBeInstanceOf(SlugTakenError);
        const variants = (await getProduct(tx, numbered))!.variants;
        await expect(
          saveProduct(tx, tenantA, single({ id: numbered, slug: "wunsch", variants })),
        ).rejects.toBeInstanceOf(SlugTakenError);
      });
    });

    it("leitet nach dem Umzug weiter, ohne Ketten und ohne Schleife", async () => {
      await withTenant(app, tenantA, async (tx) => {
        const id = await saveProduct(tx, tenantA, single({ slug: "eins" }));
        const variants = (await getProduct(tx, id))!.variants;
        const move = (slug: string | null) =>
          saveProduct(tx, tenantA, single({ id, title: "Neuer Titel", slug, variants }));
        await saveRedirect(tx, tenantA, {
          fromPath: "/alt/eins",
          toPath: "/produkt/eins",
          source: "shopify",
        });
        await move(null);
        expect(await slugOf(tx, id)).toBe("eins");
        await move("zwei");
        await move("drei");
        expect(await slugOf(tx, id)).toBe("drei");
        for (const path of ["/alt/eins", "/produkt/eins", "/produkt/zwei"])
          expect(await findRedirect(tx, path)).toBe("/produkt/drei");
        await move("eins");
        expect(await findRedirect(tx, "/produkt/eins")).toBeNull();
        for (const path of ["/alt/eins", "/produkt/zwei", "/produkt/drei"])
          expect(await findRedirect(tx, path)).toBe("/produkt/eins");
      });
    });

    it("dieselbe Adresse ist bei einer anderen Firma frei", async () => {
      const id = await withTenant(app, tenantB, (tx) =>
        saveProduct(tx, tenantB, single({ slug: "wunsch", slugExact: true })),
      );
      expect(await withTenant(app, tenantB, (tx) => slugOf(tx, id))).toBe("wunsch");
    });
  });

  it("Marke und SEO-Felder: gespeichert, ohne Angabe unverändert, leer = entfernt", async () => {
    const seo = {
      brand: "Filzwerk",
      seoTitle: "Eigener Titel",
      seoDescription: "Kurz gesagt",
      seoKeyword: "Filz",
    };
    const input = {
      ...shirt({ title: "Mit Marke" }),
      options: [],
      variants: [{ optionValues: {}, sku: "SEO-1", ean: null, priceGross: 100, taxRate: 19 }],
    };
    await withTenant(app, tenantB, async (tx) => {
      const id = await saveProduct(tx, tenantB, { ...input, ...seo });
      const saved = (await getProduct(tx, id))!;
      expect(saved).toMatchObject(seo);
      const again = {
        ...input,
        id,
        variants: [{ ...input.variants[0]!, id: saved.variants[0]!.id }],
      };
      await saveProduct(tx, tenantB, again);
      expect(await getProduct(tx, id)).toMatchObject(seo);
      await saveProduct(tx, tenantB, { ...again, brand: "" });
      expect(await getProduct(tx, id)).toMatchObject({ ...seo, brand: "" });
      await deleteProduct(tx, id);
    });
  });

  it("SKU ist pro Tenant eindeutig, aber zwischen Tenants frei", async () => {
    await expect(
      withTenant(app, tenantA, (tx) => saveProduct(tx, tenantA, shirt({ title: "Doppelt" }))),
    ).rejects.toThrow();
    const id = await withTenant(app, tenantB, (tx) => saveProduct(tx, tenantB, shirt()));
    expect(id).toBeTruthy();
  });

  it("aktualisiert, tauscht SKUs und löscht entfernte Varianten", async () => {
    const id = await withTenant(app, tenantB, (tx) =>
      saveProduct(
        tx,
        tenantB,
        shirt({
          title: "Tausch",
          variants: [
            { optionValues: { Größe: "S" }, sku: "T-1", ean: null, priceGross: 100, taxRate: 19 },
            { optionValues: { Größe: "M" }, sku: "T-2", ean: null, priceGross: 200, taxRate: 19 },
          ],
        }),
      ),
    );
    const before = (await withTenant(app, tenantB, (tx) => getProduct(tx, id)))!;
    const [s, m] = before.variants;
    await withTenant(app, tenantB, (tx) =>
      saveProduct(tx, tenantB, {
        ...shirt({ title: "Tausch" }),
        id,
        variants: [
          {
            id: s!.id,
            optionValues: { Größe: "S" },
            sku: "T-2",
            ean: "4006381333931",
            priceGross: 150,
            taxRate: 7,
          },
        ],
      }),
    );
    const after = (await withTenant(app, tenantB, (tx) => getProduct(tx, id)))!;
    expect(after.variants).toHaveLength(1);
    expect(after.variants[0]).toMatchObject({ id: s!.id, sku: "T-2", priceGross: 150, taxRate: 7 });
    expect(after.variants.some((v) => v.id === m!.id)).toBe(false);
  });

  it("Tenant A sieht und ändert keine Artikel von B", async () => {
    const listA = await withTenant(app, tenantA, (tx) => listProducts(tx));
    const listB = await withTenant(app, tenantB, (tx) => listProducts(tx));
    const idsA = new Set(listA.map((p) => p.id));
    expect(listB.some((p) => idsA.has(p.id))).toBe(false);
    const foreign = listB[0]!;
    expect(await withTenant(app, tenantA, (tx) => getProduct(tx, foreign.id))).toBeNull();
    await expect(
      withTenant(app, tenantA, (tx) => saveProduct(tx, tenantA, { ...shirt(), id: foreign.id })),
    ).rejects.toThrow("Artikel nicht gefunden");
  });

  it("eine Variante kann nicht an den Artikel eines anderen Tenants gehängt werden", async () => {
    const [foreign] = await withTenant(app, tenantB, (tx) => tx.select().from(products).limit(1));
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.insert(variants).values({
          tenantId: tenantA,
          productId: foreign!.id,
          sku: "FREMD",
          priceGross: 1,
          taxRate: 19,
        }),
      ),
    ).rejects.toThrow();
  });

  it("sucht in Titel, SKU und EAN", async () => {
    const byTitle = await withTenant(app, tenantB, (tx) => listProducts(tx, { q: "tausch" }));
    const byEan = await withTenant(app, tenantB, (tx) => listProducts(tx, { q: "40063813" }));
    const bySku = await withTenant(app, tenantB, (tx) => listProducts(tx, { q: "shirt-m" }));
    expect(byTitle.map((p) => p.title)).toEqual(["Tausch"]);
    expect(byEan.map((p) => p.title)).toEqual(["Tausch"]);
    expect(bySku.map((p) => p.title)).toEqual(["Merino-Shirt"]);
    // % ist kein Platzhalter
    expect(await withTenant(app, tenantB, (tx) => listProducts(tx, { q: "%" }))).toEqual([]);
  });

  it("gelöschte Kategorie lässt Artikel ohne Kategorie zurück", async () => {
    const id = await withTenant(app, tenantA, async (tx) => {
      const category = await createCategory(tx, tenantA, "Oberteile");
      const productId = await saveProduct(
        tx,
        tenantA,
        shirt({
          title: "Mit Kategorie",
          categoryId: category.id,
          variants: [{ optionValues: {}, sku: "KAT-1", ean: null, priceGross: 1, taxRate: 19 }],
          options: [],
        }),
      );
      const filtered = await listProducts(tx, { categoryId: category.id });
      expect(filtered.map((p) => p.categoryName)).toEqual(["Oberteile"]);
      await deleteCategory(tx, category.id);
      return productId;
    });
    const product = await withTenant(app, tenantA, (tx) => getProduct(tx, id));
    expect(product?.categoryId).toBeNull();
    expect(product?.tenantId).toBe(tenantA);
  });

  it("Blättern: gleiches Änderungsdatum liefert jeden Artikel genau einmal", async () => {
    const tenantP = await makeTenant("kat-seiten");
    try {
      const ids: string[] = [];
      for (let i = 0; i < 12; i++)
        ids.push(
          await withTenant(app, tenantP, (tx) =>
            saveProduct(
              tx,
              tenantP,
              shirt({
                title: `Teil ${i}`,
                options: [],
                variants: [
                  { optionValues: {}, sku: `P-${i}`, ean: null, priceGross: 990, taxRate: 19 },
                ],
              }),
            ),
          ),
        );
      const sorted = [...ids].sort();
      // Rückwärts schreiben, damit die Ablage in der Tabelle nicht zufällig schon zur ID passt
      const sameTime = new Date("2026-12-29T20:00:00.000Z");
      await withTenant(app, tenantP, async (tx) => {
        for (const id of [...sorted].reverse())
          await tx.update(products).set({ updatedAt: sameTime }).where(eq(products.id, id));
      });
      const paged: string[] = [];
      for (let offset = 0; offset < 12; offset += 5) {
        const page = await withTenant(app, tenantP, (tx) =>
          listProducts(tx, {}, { limit: 5, offset }),
        );
        paged.push(...page.map((p) => p.id));
      }
      expect(paged).toEqual(sorted);
    } finally {
      await owner.delete(tenants).where(eq(tenants.id, tenantP));
    }
  });
});

describe("Artikel gesammelt aktivieren", () => {
  it("setzt ausgewählte oder alle Treffer eines Filters, nur im eigenen Tenant", async () => {
    const tenantC = await makeTenant("kat-c");
    try {
      const mk = (title: string, sku: string) =>
        withTenant(app, tenantC, (tx) =>
          saveProduct(
            tx,
            tenantC,
            shirt({
              title,
              active: false,
              options: [],
              variants: [{ optionValues: {}, sku, ean: null, priceGross: 990, taxRate: 19 }],
            }),
          ),
        );
      const a = await mk("Kalender Classic", "K-1");
      const b = await mk("Kalender Gourmet", "K-2");
      const c = await mk("Tasse", "T-1");
      const active = () =>
        withTenant(app, tenantC, async (tx) =>
          (await listProducts(tx, { status: "active" })).map((p) => p.title).sort(),
        );

      // Alle Treffer der Suche „Kalender“
      expect(
        await withTenant(app, tenantC, (tx) =>
          setProductsActive(tx, { filter: { q: "kalender" } }, true),
        ),
      ).toBe(2);
      expect(await active()).toEqual(["Kalender Classic", "Kalender Gourmet"]);
      // Schon aktive zählen nicht noch einmal
      expect(
        await withTenant(app, tenantC, (tx) => setProductsActive(tx, { ids: [a, c] }, true)),
      ).toBe(1);
      expect(
        await withTenant(app, tenantC, (tx) => setProductsActive(tx, { ids: [a, b] }, false)),
      ).toBe(2);
      expect(await active()).toEqual(["Tasse"]);
      // Fremde IDs und leere Auswahl ändern nichts
      expect(
        await withTenant(app, tenantA, (tx) => setProductsActive(tx, { ids: [c] }, false)),
      ).toBe(0);
      expect(
        await withTenant(app, tenantC, (tx) => setProductsActive(tx, { ids: [] }, false)),
      ).toBe(0);
      expect(await active()).toEqual(["Tasse"]);
    } finally {
      await owner.delete(tenants).where(eq(tenants.id, tenantC));
    }
  });
});

describe("Produktbilder", () => {
  const img = (productId: string, name: string) => ({
    productId,
    basePath: `tenants/x/products/${productId}/${name}`,
    widths: [320, 640],
    width: 800,
    height: 800,
  });

  it("hängt an, sortiert, ordnet Varianten zu und bleibt beim Löschen der Variante", async () => {
    await withTenant(app, tenantA, async (tx) => {
      const productId = await saveProduct(
        tx,
        tenantA,
        shirt({
          title: "Mit Bildern",
          variants: [
            { optionValues: { Größe: "S" }, sku: "BILD-S", ean: null, priceGross: 1, taxRate: 19 },
            { optionValues: { Größe: "M" }, sku: "BILD-M", ean: null, priceGross: 1, taxRate: 19 },
          ],
        }),
      );
      const a = await addProductImage(tx, tenantA, img(productId, "a"));
      const b = await addProductImage(tx, tenantA, img(productId, "b"));
      expect([a.position, b.position]).toEqual([0, 1]);
      await reorderProductImages(tx, productId, [b.id, a.id]);
      expect((await listProductImages(tx, productId)).map((i) => i.id)).toEqual([b.id, a.id]);

      const product = (await getProduct(tx, productId))!;
      const variantM = product.variants.find((v) => v.sku === "BILD-M")!;
      await updateProductImage(tx, a.id, { variantId: variantM.id, alt: "Grün, Größe M" });
      // Variante M fällt weg → Bild bleibt, nur ohne Variante
      await saveProduct(tx, tenantA, {
        ...shirt({ title: "Mit Bildern" }),
        id: productId,
        options: [{ name: "Größe", values: ["S"] }],
        variants: [{ ...product.variants[0]!, ean: null }],
      });
      const after = await listProductImages(tx, productId);
      expect(after.find((i) => i.id === a.id)).toMatchObject({
        variantId: null,
        alt: "Grün, Größe M",
      });

      // Datei tauschen: Platz und Alt-Text bleiben, der alte Stand kommt zurück
      const old = await replaceProductImage(tx, productId, a.id, img(productId, "neu"));
      expect(old?.basePath).toContain("/a");
      const replaced = (await listProductImages(tx, productId)).find((i) => i.id === a.id);
      expect(replaced).toMatchObject({ alt: "Grün, Größe M", position: 1 });
      expect(replaced?.basePath).toContain("/neu");
      // Bild eines anderen Artikels: nichts ändert sich
      expect(await replaceProductImage(tx, randomUUID(), a.id, img(productId, "x"))).toBeNull();

      expect((await deleteProductImage(tx, b.id))?.basePath).toContain("/b");
      expect(await listProductImages(tx, productId)).toHaveLength(1);
    });
  });

  it("Bilder sind pro Tenant getrennt, Varianten anderer Tenants nicht zuordenbar", async () => {
    const [foreignVariant] = await withTenant(app, tenantB, (tx) =>
      tx.select().from(variants).limit(1),
    );
    await expect(
      withTenant(app, tenantA, async (tx) => {
        const [own] = await tx.select().from(products).limit(1);
        const image = await addProductImage(tx, tenantA, img(own!.id, "c"));
        await updateProductImage(tx, image.id, { variantId: foreignVariant!.id });
      }),
    ).rejects.toThrow();
    const seenByB = await withTenant(app, tenantB, (tx) => tx.select().from(products));
    for (const p of seenByB) {
      expect(await withTenant(app, tenantB, (tx) => listProductImages(tx, p.id))).toEqual([]);
    }
  });
});

describe("Videos der Galerie (Q10)", () => {
  const img = (productId: string, name: string) => ({
    productId,
    basePath: `tenants/x/products/${productId}/${name}`,
    widths: [320],
    width: 800,
    height: 800,
  });

  const one = (title: string, sku: string) =>
    shirt({
      title,
      options: [],
      variants: [{ optionValues: {}, sku, ean: null, priceGross: 100, taxRate: 19 }],
    });

  it("teilt die Reihe mit den Bildern, das Titelbild bleibt ein Bild", async () => {
    await withTenant(app, tenantA, async (tx) => {
      const productId = await saveProduct(tx, tenantA, one("Mit Video", "VIDEO-1"));
      const a = await addProductImage(tx, tenantA, img(productId, "a"));
      const yt = await addProductVideo(tx, tenantA, {
        productId,
        kind: "youtube",
        externalId: "bU2ldhPTTjY",
      });
      const b = await addProductImage(tx, tenantA, img(productId, "b"));
      const file = await addProductVideo(tx, tenantA, {
        productId,
        kind: "file",
        path: `tenants/x/products/${productId}/clip.mp4`,
        size: 1234,
      });
      expect([a.position, yt.position, b.position, file.position]).toEqual([0, 1, 2, 3]);
      expect(await countProductVideos(tx, productId)).toBe(2);

      // Video nach vorn: das erste Bild rückt davor
      await reorderProductMedia(tx, productId, [file.id, b.id, yt.id, a.id]);
      const images = await listProductImages(tx, productId);
      const videos = await listProductVideos(tx, productId);
      expect(mergeGallery(images, videos).map((e) => e.item.id)).toEqual([
        b.id,
        file.id,
        yt.id,
        a.id,
      ]);

      expect(await updateProductVideo(tx, productId, yt.id, { title: "So wird es montiert" })).toBe(
        true,
      );
      // Fremder Artikel: nichts ändert sich
      expect(await updateProductVideo(tx, randomUUID(), yt.id, { title: "x" })).toBe(false);
      expect(await deleteProductVideo(tx, randomUUID(), yt.id)).toBeNull();
      expect((await deleteProductVideo(tx, productId, file.id))?.path).toContain("clip.mp4");
      expect((await listProductVideos(tx, productId)).map((v) => v.title)).toEqual([
        "So wird es montiert",
      ]);
    });
  });

  it("prüft die Quelle und trennt nach Tenant", async () => {
    const productId = await withTenant(app, tenantA, (tx) =>
      saveProduct(tx, tenantA, one("Video-Quelle", "VIDEO-2")),
    );
    // YouTube ohne ID verletzt die Prüfung in der Tabelle
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.execute(
          sql`insert into product_videos (tenant_id, product_id, kind) values (${tenantA}, ${productId}, 'youtube')`,
        ),
      ),
    ).rejects.toThrow();
    await withTenant(app, tenantA, (tx) =>
      addProductVideo(tx, tenantA, { productId, kind: "vimeo", externalId: "76979871" }),
    );
    expect(await withTenant(app, tenantB, (tx) => listProductVideos(tx, productId))).toEqual([]);
    // Artikel eines anderen Tenants: Fremdschlüssel/RLS lassen das Einfügen scheitern
    await expect(
      withTenant(app, tenantB, (tx) =>
        addProductVideo(tx, tenantB, { productId, kind: "youtube", externalId: "zNVJNhlYUfU" }),
      ),
    ).rejects.toThrow();
  });
});
