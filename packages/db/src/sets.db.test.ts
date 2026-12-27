import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { BoxError, setProductBox, setProductDelivery } from "./queries/boxes.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { deleteProduct, getProduct, saveProduct } from "./queries/catalog.js";
import { listFeedProducts } from "./queries/chatgpt-ads.js";
import { cancelOrder, placeOrder } from "./queries/orders.js";
import {
  saveSet,
  saveSetBySkus,
  setCandidates,
  setComponentsWithStock,
  SetError,
} from "./queries/sets.js";
import {
  bookStock,
  countLowStock,
  listStockOverview,
  SetStockError,
  setMinStock,
  stockForVariants,
} from "./queries/stock.js";
import { getStorefrontProduct, listStorefrontProducts } from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import { orderItems, setComponents, shops, tenants, user } from "./schema/index.js";

/* Sets / Verkaufsstücklisten (Phase J). */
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
const created: string[] = [];
const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  if (created.length > 0)
    await owner.delete(tenants).where(
      sql`${tenants.id} in (${sql.join(
        created.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

/** Firma mit Zange (5 Stück), Gewürz (7 Stück) und einem Grillset (ohne Inhalt) */
async function setup() {
  const userId = randomUUID();
  const label = `set-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const product = (tx: Parameters<Parameters<typeof inTenant>[0]>[0], title: string, sku: string) =>
    saveProduct(tx, tenant, {
      title,
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `${sku}-${run}`, ean: null, priceGross: 1000, taxRate: 19 },
      ],
    });
  return inTenant(async (tx) => {
    const [shop] = await tx.select().from(shops);
    const zangeId = await product(tx, "Grillzange", `ZANGE-${label}`);
    const gewuerzId = await product(tx, "Grillgewürz", `GEW-${label}`);
    const setId = await product(tx, "Grillset", `SET-${label}`);
    const zange = (await getProduct(tx, zangeId))!.variants[0]!.id;
    const gewuerz = (await getProduct(tx, gewuerzId))!.variants[0]!.id;
    const setVariant = (await getProduct(tx, setId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: zange, quantity: 5, reason: "receipt" });
    await bookStock(tx, tenant, { variantId: gewuerz, quantity: 7, reason: "receipt" });
    return {
      tenant,
      inTenant,
      shopId: shop!.id,
      label,
      zangeId,
      gewuerzId,
      setId,
      zange,
      gewuerz,
      setVariant,
    };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Grillset = 1 Zange + 2 Gewürz → lieferbar min(5/1, 7/2) = 3 */
const makeSet = (s: Setup) =>
  s.inTenant((tx) =>
    saveSet(tx, s.tenant, s.setId, [
      { variantId: s.zange, quantity: 1 },
      { variantId: s.gewuerz, quantity: 2 },
    ]),
  );

async function buy(s: Setup, quantity: number) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.setVariant, quantity);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: `kunde-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
    });
  });
}

const stock = (s: Setup) => s.inTenant((tx) => stockForVariants(tx, [s.zange, s.gewuerz]));

describe("Set", () => {
  it("ist so oft lieferbar, wie die Inhalte reichen – im Shop, Warenkorb, Feed und Admin", async () => {
    const s = await setup();
    await makeSet(s);
    await s.inTenant(async (tx) => {
      const page = await getStorefrontProduct(tx, (await getProduct(tx, s.setId))!.slug);
      expect(page!.isSet).toBe(true);
      expect(page!.variants[0]!.stock).toBe(3);
      const cards = await listStorefrontProducts(tx, { inStockOnly: true });
      expect(cards.map((c) => c.id)).toContain(s.setId);
      const feed = await listFeedProducts(tx);
      expect(feed.find((p) => p.id === s.setId)!.variants[0]!.stock).toBe(3);
      const view = await setComponentsWithStock(tx, s.setVariant);
      expect(view.map((c) => [c.title, c.quantity, c.stock])).toEqual([
        ["Grillzange", 1, 5],
        ["Grillgewürz", 2, 7],
      ]);
      // Sets stehen nicht im Lager und nicht in der Warnliste
      await setMinStock(tx, s.setVariant, 10);
      expect((await listStockOverview(tx)).map((r) => r.variantId)).not.toContain(s.setVariant);
      expect(await countLowStock(tx)).toBe(0);
      // Warenkorb begrenzt auf 3 und zeigt den Inhalt
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, s.setVariant, 5);
      const cart = await getCart(tx, cartId, s.shopId);
      expect(cart!.lines[0]!.quantity).toBe(3);
      expect(cart!.lines[0]!.label).toBe("1 × Grillzange, 2 × Grillgewürz");
    });
  });

  it("Kauf bucht die Inhalte, Storno bucht sie zurück", async () => {
    const s = await setup();
    await makeSet(s);
    const order = await buy(s, 2);
    expect(Object.fromEntries(await stock(s))).toEqual({ [s.zange]: 3, [s.gewuerz]: 3 });
    const [item] = await s.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    );
    expect(item!.variantId).toBe(s.setVariant);
    expect(item!.selection).toEqual([
      { variantId: s.zange, quantity: 1, title: "Grillzange" },
      { variantId: s.gewuerz, quantity: 2, title: "Grillgewürz" },
    ]);
    await s.inTenant((tx) => cancelOrder(tx, s.tenant, order.id));
    expect(Object.fromEntries(await stock(s))).toEqual({ [s.zange]: 5, [s.gewuerz]: 7 });
  });

  it("ohne Inhalt nicht bestellbar, mehr als vorrätig abgelehnt", async () => {
    const s = await setup();
    await s.inTenant((tx) => saveSet(tx, s.tenant, s.setId, []));
    await expect(buy(s, 1)).rejects.toThrow();
    await makeSet(s);
    await buy(s, 3);
    await expect(buy(s, 1)).rejects.toThrow();
  });

  it("Regeln: kein eigener Bestand, keine Sets im Set, Inhalt nicht löschbar", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      // Eigener Bestand muss vorher 0 sein
      await bookStock(tx, s.tenant, { variantId: s.setVariant, quantity: 2, reason: "receipt" });
      await expect(
        saveSet(tx, s.tenant, s.setId, [{ variantId: s.zange, quantity: 1 }]),
      ).rejects.toThrow(/2 Stück eigenen Bestand/);
      await bookStock(tx, s.tenant, {
        variantId: s.setVariant,
        quantity: -2,
        reason: "correction",
      });
    });
    await makeSet(s);
    await s.inTenant(async (tx) => {
      await expect(
        bookStock(tx, s.tenant, { variantId: s.setVariant, quantity: 1, reason: "receipt" }),
      ).rejects.toBeInstanceOf(SetStockError);
      await expect(
        saveSet(tx, s.tenant, s.zangeId, [{ variantId: s.setVariant, quantity: 1 }]),
      ).rejects.toBeInstanceOf(SetError);
      await expect(
        saveSet(tx, s.tenant, s.setId, [{ variantId: s.setVariant, quantity: 1 }]),
      ).rejects.toBeInstanceOf(SetError);
      // Die Zange steckt im Set → kann selbst kein Set werden (Kreis)
      await expect(
        saveSet(tx, s.tenant, s.zangeId, [{ variantId: s.gewuerz, quantity: 1 }]),
      ).rejects.toThrow(/dem Set „Grillset“/);
      await expect(deleteProduct(tx, s.zangeId)).rejects.toThrow(/dem Set „Grillset“/);
      await expect(setProductBox(tx, s.setId, { kind: "curated" })).rejects.toBeInstanceOf(
        BoxError,
      );
      await expect(setProductDelivery(tx, s.setId, "none")).rejects.toBeInstanceOf(BoxError);
      // Kandidaten: weder das Set noch der Artikel selbst
      const candidates = (await setCandidates(tx, s.zangeId)).map((c) => c.variantId);
      expect(candidates).toEqual([s.gewuerz]);
      // Zurück zum normalen Artikel: Inhalt weg, Zange wieder löschbar
      await saveSet(tx, s.tenant, s.setId, null);
      expect(await tx.select().from(setComponents)).toEqual([]);
      expect((await getProduct(tx, s.setId))!.isSet).toBe(false);
      await deleteProduct(tx, s.zangeId);
    });
  });

  it("J3: Set mit Varianten – eigener Inhalt je Variante, leere Variante nicht bestellbar", async () => {
    const s = await setup();
    await makeSet(s);
    // Grillset bekommt Größen S und M; die neue Variante M startet ohne Inhalt
    const setM = await s.inTenant(async (tx) => {
      const set = (await getProduct(tx, s.setId))!;
      await saveProduct(tx, s.tenant, {
        id: s.setId,
        title: set.title,
        description: "",
        categoryId: null,
        active: true,
        options: [{ name: "Größe", values: ["S", "M"] }],
        variants: [
          {
            id: s.setVariant,
            optionValues: { Größe: "S" },
            sku: set.variants[0]!.sku,
            ean: null,
            priceGross: 1000,
            taxRate: 19,
          },
          {
            optionValues: { Größe: "M" },
            sku: `SET-M-${run}`,
            ean: null,
            priceGross: 1500,
            taxRate: 19,
          },
        ],
      });
      return (await getProduct(tx, s.setId))!.variants[1]!.id;
    });
    await s.inTenant(async (tx) => {
      const page = await getStorefrontProduct(tx, (await getProduct(tx, s.setId))!.slug);
      expect(page!.variants.map((v) => v.stock)).toEqual([3, 0]);
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await expect(addToCart(tx, s.tenant, cartId, setM, 1)).rejects.toThrow();
      // Eine Liste reicht bei mehreren Varianten nicht
      await expect(
        saveSet(tx, s.tenant, s.setId, [{ variantId: s.zange, quantity: 1 }]),
      ).rejects.toThrow(/je Variante/);
      // Fremde Variante wird abgelehnt
      await expect(
        saveSet(tx, s.tenant, s.setId, { [s.zange]: [{ variantId: s.gewuerz, quantity: 1 }] }),
      ).rejects.toThrow(/Variante nicht gefunden/);
      // M: 2 Zangen + 3 Gewürz → min(5/2, 7/3) = 2
      await saveSet(tx, s.tenant, s.setId, {
        [s.setVariant]: [
          { variantId: s.zange, quantity: 1 },
          { variantId: s.gewuerz, quantity: 2 },
        ],
        [setM]: [
          { variantId: s.zange, quantity: 2 },
          { variantId: s.gewuerz, quantity: 3 },
        ],
      });
      const after = await getStorefrontProduct(tx, (await getProduct(tx, s.setId))!.slug);
      expect(after!.variants.map((v) => v.stock)).toEqual([3, 2]);
      expect((await setComponentsWithStock(tx, setM)).map((c) => c.quantity)).toEqual([2, 3]);
    });
    // Kauf von M bucht die Inhalte von M
    await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, setM, 1);
      await placeOrder(tx, {
        tenantId: s.tenant,
        shopId: s.shopId,
        cartId,
        email: `kunde-${run}@example.com`,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
        allowSubscriptions: false,
      });
    });
    expect(Object.fromEntries(await stock(s))).toEqual({ [s.zange]: 3, [s.gewuerz]: 4 });
    // Umstellen eines Artikels mit Varianten: jede Variante braucht Bestand 0
    await s.inTenant(async (tx) => {
      await saveSet(tx, s.tenant, s.setId, null);
      await bookStock(tx, s.tenant, { variantId: setM, quantity: 1, reason: "receipt" });
      await expect(
        saveSet(tx, s.tenant, s.setId, { [s.setVariant]: [{ variantId: s.zange, quantity: 1 }] }),
      ).rejects.toThrow(/Die Variante SET-M-.* hat noch 1 Stück/);
    });
  });

  it("Umzug: Inhalt per SKU; fehlt eine SKU, bleibt das Set leer", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      const ok = await saveSetBySkus(tx, s.tenant, s.setId, [
        { sku: `ZANGE-${s.label}-${run}`, quantity: 1 },
        { sku: `GEW-${s.label}-${run}`, quantity: 1 },
        { sku: `GEW-${s.label}-${run}`, quantity: 1 },
      ]);
      expect(ok.missing).toEqual([]);
      expect((await setComponentsWithStock(tx, s.setVariant)).map((c) => c.quantity)).toEqual([
        1, 2,
      ]);
      const missing = await saveSetBySkus(tx, s.tenant, s.setId, [
        { sku: `ZANGE-${s.label}-${run}`, quantity: 1 },
        { sku: "GIBTS-NICHT", quantity: 1 },
      ]);
      expect(missing.missing).toEqual(["GIBTS-NICHT"]);
      expect(await setComponentsWithStock(tx, s.setVariant)).toEqual([]);
      expect((await getProduct(tx, s.setId))!.isSet).toBe(true);
    });
  });
});
