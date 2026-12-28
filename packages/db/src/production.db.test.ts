import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, createDb } from "./client.js";
import { berlinToday } from "./batch-rules.js";
import { runMigrations } from "./migrations.js";
import { setBatchTracked } from "./queries/batches.js";
import { addToCart, createCart } from "./queries/cart.js";
import { deleteProduct, getProduct, saveProduct } from "./queries/catalog.js";
import { placeOrder } from "./queries/orders.js";
import {
  disassemble,
  listProductions,
  produce,
  ProductionError,
  productionPreview,
} from "./queries/production.js";
import { purchasableVariants, salesByVariant } from "./queries/purchasing.js";
import { saveSet, SetError } from "./queries/sets.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { getStorefrontProduct } from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import {
  productions,
  products,
  shops,
  stockBatches,
  stockMovements,
  tenants,
  user,
} from "./schema/index.js";

/* Fertigung: vorproduzierte Sets mit eigenem Bestand. */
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

function day(offset: number): string {
  const d = new Date(`${berlinToday()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Firma mit Tasse (5), Kaffee (7) und Geschenkkorb = 1 Tasse + 2 Kaffee, vorproduziert */
async function setup() {
  const userId = randomUUID();
  const label = `fert-${created.length}`;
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
    const tasseId = await product(tx, "Tasse", `TASSE-${label}`);
    const kaffeeId = await product(tx, "Kaffee", `KAFFEE-${label}`);
    const korbId = await product(tx, "Geschenkkorb", `KORB-${label}`);
    const tasse = (await getProduct(tx, tasseId))!.variants[0]!.id;
    const kaffee = (await getProduct(tx, kaffeeId))!.variants[0]!.id;
    const korb = (await getProduct(tx, korbId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: tasse, quantity: 5, reason: "receipt" });
    await bookStock(tx, tenant, { variantId: kaffee, quantity: 7, reason: "receipt" });
    await saveSet(
      tx,
      tenant,
      korbId,
      [
        { variantId: tasse, quantity: 1 },
        { variantId: kaffee, quantity: 2 },
      ],
      { assembled: true },
    );
    return {
      tenant,
      userId,
      inTenant,
      shopId: shop!.id,
      tasseId,
      kaffeeId,
      korbId,
      tasse,
      kaffee,
      korb,
    };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

const stock = (s: Setup) =>
  s.inTenant(async (tx) => {
    const map = await stockForVariants(tx, [s.tasse, s.kaffee, s.korb]);
    return { tasse: map.get(s.tasse), kaffee: map.get(s.kaffee), korb: map.get(s.korb) };
  });

async function buyKorb(s: Setup, quantity: number) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.korb, quantity);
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

describe("Fertigung", () => {
  it("vorproduziert: eigener Bestand statt Bestand aus den Inhalten", async () => {
    const s = await setup();
    const row = await s.inTenant(
      async (tx) => (await tx.select().from(products).where(eq(products.id, s.korbId)))[0],
    );
    expect(row).toMatchObject({ isSet: false, assembled: true });
    expect(await stock(s)).toEqual({ tasse: 5, kaffee: 7, korb: 0 });
    const shopProduct = await s.inTenant((tx) => getStorefrontProduct(tx, "geschenkkorb", true));
    // Das Set wäre min(5, 7/2) = 3 lieferbar – vorproduziert zählt nur Gefertigtes
    expect(shopProduct?.variants[0]?.stock).toBe(0);
  });

  it("fertigt aus dem Rezept, verkauft dann nur Fertigware und zerlegt zurück", async () => {
    const s = await setup();
    const preview = await s.inTenant((tx) => productionPreview(tx, s.tenant, s.korb));
    expect(preview.possible).toBe(3);
    expect(preview.recipe.map((r) => [r.quantity, r.available])).toEqual([
      [1, 5],
      [2, 7],
    ]);
    expect(preview.batchTracked).toBe(false);

    const result = await s.inTenant((tx) =>
      produce(tx, s.tenant, { variantId: s.korb, quantity: 2, userId: s.userId }),
    );
    expect(await stock(s)).toEqual({ tasse: 3, kaffee: 3, korb: 2 });
    const journal = await s.inTenant((tx) =>
      tx
        .select({ variantId: stockMovements.variantId, quantity: stockMovements.quantity })
        .from(stockMovements)
        .where(eq(stockMovements.productionId, result.productionId)),
    );
    expect(journal).toHaveLength(3);
    expect(journal).toEqual(
      expect.arrayContaining([
        { variantId: s.tasse, quantity: -2 },
        { variantId: s.kaffee, quantity: -4 },
        { variantId: s.korb, quantity: 2 },
      ]),
    );

    // Zu wenig Kaffee: nichts wird gebucht
    await expect(
      s.inTenant((tx) => produce(tx, s.tenant, { variantId: s.korb, quantity: 2 })),
    ).rejects.toThrow(/Zu wenig „Kaffee“: gebraucht 4, verkäuflich im Lager 3/);
    expect(await stock(s)).toEqual({ tasse: 3, kaffee: 3, korb: 2 });

    // Verkauf bucht die Fertigware, nicht die Inhalte
    await buyKorb(s, 1);
    expect(await stock(s)).toEqual({ tasse: 3, kaffee: 3, korb: 1 });

    // Zerlegen: höchstens, was von der Fertigung noch übrig ist
    await expect(
      s.inTenant((tx) =>
        disassemble(tx, s.tenant, { productionId: result.productionId, quantity: 3 }),
      ),
    ).rejects.toThrow("höchstens 2 Stück");
    await s.inTenant((tx) =>
      disassemble(tx, s.tenant, { productionId: result.productionId, quantity: 1 }),
    );
    expect(await stock(s)).toEqual({ tasse: 4, kaffee: 5, korb: 0 });
    // Der Rest ist verkauft: im Lager liegt nichts mehr zum Zerlegen
    await expect(
      s.inTenant((tx) =>
        disassemble(tx, s.tenant, { productionId: result.productionId, quantity: 1 }),
      ),
    ).rejects.toThrow("nicht mehr genug Stück");

    const list = await s.inTenant((tx) => listProductions(tx, s.korb));
    expect(list.map((p) => [p.kind, p.quantity, p.remaining])).toEqual([
      ["disassemble", 1, 0],
      ["assemble", 2, 1],
    ]);
    expect(list[1]!.createdByName).toBe("fert-1");
  });

  it("Chargen: nimmt die früheste verkäufliche, schlägt deren MHD vor und zerlegt zurück", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      await setBatchTracked(tx, s.kaffeeId, true);
      await setBatchTracked(tx, s.korbId, true);
      // Kaffee: 7 ohne Charge, dazu abgelaufen (zählt nicht), bald und später
      for (const [number, offset, quantity] of [
        ["ALT", -3, 10],
        ["BALD", 20, 3],
        ["SPAETER", 90, 10],
      ] as const)
        await bookStock(tx, s.tenant, {
          variantId: s.kaffee,
          quantity,
          reason: "receipt",
          batch: { number, bestBefore: day(offset) },
        });
    });
    const preview = await s.inTenant((tx) => productionPreview(tx, s.tenant, s.korb));
    expect(preview.batchTracked).toBe(true);
    expect(preview.earliestBestBefore).toBe(day(20));
    // Kaffee verkäuflich 7 + 3 + 10 = 20 (ohne die abgelaufenen 10) → 10 Körbe; Tassen 5
    expect(preview.recipe[1]!.available).toBe(20);
    expect(preview.possible).toBe(5);
    expect(preview.suggestedBatch).toMatch(/^F\d{6}$/);

    await expect(
      s.inTenant((tx) => produce(tx, s.tenant, { variantId: s.korb, quantity: 1 })),
    ).rejects.toThrow("Chargenpflicht");

    const result = await s.inTenant((tx) =>
      produce(tx, s.tenant, {
        variantId: s.korb,
        quantity: 2,
        batch: { number: preview.suggestedBatch, bestBefore: day(60) },
      }),
    );
    expect(result).toMatchObject({ earliestBestBefore: day(20), laterThanContents: true });
    const batches = await s.inTenant((tx) =>
      tx
        .select({ number: stockBatches.number, onHand: stockBatches.onHand })
        .from(stockBatches)
        .where(eq(stockBatches.variantId, s.kaffee)),
    );
    // 4 Kaffee: 3 aus BALD, 1 aus SPAETER; ALT (abgelaufen) bleibt
    expect(Object.fromEntries(batches.map((b) => [b.number, b.onHand]))).toEqual({
      ALT: 10,
      BALD: 0,
      SPAETER: 9,
    });
    const korbBatch = await s.inTenant((tx) =>
      tx
        .select({ number: stockBatches.number, onHand: stockBatches.onHand })
        .from(stockBatches)
        .where(eq(stockBatches.variantId, s.korb)),
    );
    expect(korbBatch).toEqual([{ number: preview.suggestedBatch, onHand: 2 }]);
    const next = await s.inTenant((tx) => productionPreview(tx, s.tenant, s.korb));
    expect(next.suggestedBatch).toBe(`${preview.suggestedBatch}-2`);

    // Einen Korb zerlegen: 2 Kaffee zurück – zuerst in die Chargen, aus denen er kam
    await s.inTenant((tx) =>
      disassemble(tx, s.tenant, { productionId: result.productionId, quantity: 1 }),
    );
    const after = await s.inTenant((tx) =>
      tx
        .select({ number: stockBatches.number, onHand: stockBatches.onHand })
        .from(stockBatches)
        .where(eq(stockBatches.variantId, s.kaffee)),
    );
    expect(Object.fromEntries(after.map((b) => [b.number, b.onHand]))).toEqual({
      ALT: 10,
      BALD: 2,
      SPAETER: 9,
    });
    // Zweiter Korb: der Rest aus BALD und der eine aus SPAETER
    await s.inTenant((tx) =>
      disassemble(tx, s.tenant, { productionId: result.productionId, quantity: 1 }),
    );
    const done = await s.inTenant((tx) =>
      tx
        .select({ number: stockBatches.number, onHand: stockBatches.onHand })
        .from(stockBatches)
        .where(eq(stockBatches.variantId, s.kaffee)),
    );
    expect(Object.fromEntries(done.map((b) => [b.number, b.onHand]))).toEqual({
      ALT: 10,
      BALD: 3,
      SPAETER: 10,
    });
    expect(await stock(s)).toMatchObject({ tasse: 5, korb: 0 });
  });

  it("nur vorproduzierte Artikel mit Rezept; zurück zum Set nur mit Bestand 0", async () => {
    const s = await setup();
    await expect(
      s.inTenant((tx) => produce(tx, s.tenant, { variantId: s.tasse, quantity: 1 })),
    ).rejects.toThrow(ProductionError);
    await expect(
      s.inTenant((tx) => produce(tx, s.tenant, { variantId: s.korb, quantity: 0 })),
    ).rejects.toThrow("Menge 1 bis");
    await s.inTenant((tx) => produce(tx, s.tenant, { variantId: s.korb, quantity: 1 }));
    const recipe = [
      { variantId: s.tasse, quantity: 1 },
      { variantId: s.kaffee, quantity: 2 },
    ];
    await expect(s.inTenant((tx) => saveSet(tx, s.tenant, s.korbId, recipe))).rejects.toThrow(
      /noch 1 Stück eigenen Bestand – erst zerlegen oder/,
    );
    // Rezept ändern geht mit Bestand
    await s.inTenant((tx) =>
      saveSet(tx, s.tenant, s.korbId, [{ variantId: s.tasse, quantity: 2 }], { assembled: true }),
    );
    const preview = await s.inTenant((tx) => productionPreview(tx, s.tenant, s.korb));
    expect(preview.recipe.map((r) => r.quantity)).toEqual([2]);
    // Ein vorproduzierter Artikel darf selbst in ein Set (er hat eigenen Bestand)
    const box = await s.inTenant((tx) =>
      saveProduct(tx, s.tenant, {
        title: "Großer Korb",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `GROSS-${run}-${s.tenant.slice(0, 4)}`,
            ean: null,
            priceGross: 3000,
            taxRate: 19,
          },
        ],
      }),
    );
    await s.inTenant((tx) => saveSet(tx, s.tenant, box, [{ variantId: s.korb, quantity: 1 }]));
    // … dann aber nicht mehr zurück zum Set ohne Bestand
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.korb, quantity: -1, reason: "shrinkage" }),
    );
    await expect(s.inTenant((tx) => saveSet(tx, s.tenant, s.korbId, recipe))).rejects.toThrow(
      SetError,
    );
  });

  it("Bedarf: Verbrauch der Inhalte zählt wie ein Verkauf, Vorproduziertes wird nicht eingekauft", async () => {
    const s = await setup();
    const { productionId } = await s.inTenant((tx) =>
      produce(tx, s.tenant, { variantId: s.korb, quantity: 3 }),
    );
    await s.inTenant((tx) => disassemble(tx, s.tenant, { productionId, quantity: 1 }));
    const sales = await s.inTenant((tx) => salesByVariant(tx, new Date(Date.now() - 86_400_000)));
    expect(sales.get(s.tasse)?.sold).toBe(2);
    expect(sales.get(s.kaffee)?.sold).toBe(4);
    expect(sales.get(s.korb)?.sold ?? 0).toBe(0);
    const purchasable = await s.inTenant((tx) => purchasableVariants(tx));
    expect(purchasable.map((p) => p.variantId)).not.toContain(s.korb);
    expect(purchasable.map((p) => p.variantId)).toContain(s.tasse);
  });

  it("Journal und Fertigungen sind nur anhängbar; Artikel löschen lässt die Buchungen der Inhalte", async () => {
    const s = await setup();
    const { productionId } = await s.inTenant((tx) =>
      produce(tx, s.tenant, { variantId: s.korb, quantity: 1 }),
    );
    await expect(
      s.inTenant((tx) =>
        tx.update(productions).set({ quantity: 5 }).where(eq(productions.id, productionId)),
      ),
    ).rejects.toThrow();
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.korb, quantity: -1, reason: "shrinkage" }),
    );
    await s.inTenant((tx) => deleteProduct(tx, s.korbId));
    const left = await s.inTenant((tx) =>
      tx
        .select({ productionId: stockMovements.productionId, quantity: stockMovements.quantity })
        .from(stockMovements)
        .where(
          and(eq(stockMovements.variantId, s.kaffee), eq(stockMovements.reason, "production")),
        ),
    );
    expect(left).toEqual([{ productionId: null, quantity: -2 }]);
    expect(await stock(s)).toMatchObject({ tasse: 4, kaffee: 5 });
  });
});
