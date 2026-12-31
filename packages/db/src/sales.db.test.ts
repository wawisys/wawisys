import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday } from "./batch-rules.js";
import { berlinParts, STANDARD_SALE_TEXTS } from "./automation-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  advanceRuns,
  createManualRun,
  endSaleRun,
  getRun,
  listAutomationLog,
  pauseAutomation,
  type WriteTexts,
} from "./queries/automations.js";
import { campaignForRun } from "./queries/campaigns.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { listFeedProducts } from "./queries/chatgpt-ads.js";
import { lowestPrices } from "./queries/prices.js";
import { remnantCandidates } from "./queries/remnants.js";
import { activeSales, endSale, saleEndsAt, startSale } from "./queries/sales.js";
import { bookStock } from "./queries/stock.js";
import { listStorefrontProducts } from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import {
  priceHistory,
  productImages,
  products,
  productSalePrices,
  productSales,
  shops,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/* Befristeter Rabatt (Sprint M19): Preis auf Zeit, Tiefstpreis der 30 Tage, Shop, Korb, KI Automat */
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
const today = berlinToday();
const HOUR = 3_600_000;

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

const standard: WriteTexts = async () => ({
  texts: STANDARD_SALE_TEXTS,
  source: "standard",
  note: "KI aus",
  ms: null,
});

/**
 * Firma mit einem Artikel in zwei Größen: S 20,00 € (vor 10 Tagen 18,00 €), M 25,00 €, 8 Stück
 * je Größe, mit Bild
 */
async function setup() {
  const userId = randomUUID();
  const label = `rabatt-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const { productId, small, medium, shopId } = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Gartenschere",
      description: "Scharf und leicht.",
      categoryId: null,
      active: true,
      options: [{ name: "Größe", values: ["S", "M"] }],
      variants: [
        {
          optionValues: { Größe: "S" },
          sku: `S-${label}-${run}`,
          ean: null,
          priceGross: 2000,
          taxRate: 19,
        },
        {
          optionValues: { Größe: "M" },
          sku: `M-${label}-${run}`,
          ean: null,
          priceGross: 2500,
          taxRate: 19,
        },
      ],
    });
    await tx.insert(productImages).values({
      tenantId: tenant,
      productId: id,
      basePath: `test/${run}`,
      widths: [320],
      width: 320,
      height: 320,
    });
    const product = (await getProduct(tx, id))!;
    for (const v of product.variants)
      await bookStock(tx, tenant, { variantId: v.id, quantity: 8, reason: "receipt" });
    const [shop] = await tx.select().from(shops);
    return {
      productId: id,
      small: product.variants.find((v) => v.priceGross === 2000)!.id,
      medium: product.variants.find((v) => v.priceGross === 2500)!.id,
      shopId: shop!.id,
    };
  });
  // Preisverlauf: vor 10 Tagen 18,00 € für S (die App darf den Verlauf nicht schreiben)
  await owner.insert(priceHistory).values({
    tenantId: tenant,
    variantId: small,
    priceGross: 1800,
    validFrom: new Date(Date.now() - 10 * 86_400_000),
  });
  return { tenant, inTenant, userId, productId, small, medium, shopId };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const cartPrices = async (s: Setup) =>
  s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.small, 1);
    await addToCart(tx, s.tenant, cartId, s.medium, 1);
    const cart = (await getCart(tx, cartId, s.shopId))!;
    return Object.fromEntries(cart.lines.map((l) => [l.variantId, l]));
  });

describe("Befristeter Rabatt (Sprint M19)", () => {
  it("rechnet vom Tiefstpreis der 30 Tage, lässt den normalen Preis stehen und gilt im Korb", async () => {
    const s = await setup();
    const sale = await s.inTenant((tx) =>
      startSale(tx, s.tenant, {
        productId: s.productId,
        percent: 20,
        endsOn: addDays(today, 3),
        userId: s.userId,
      }),
    );
    // S: 20 % von 18,00 € (Tiefstpreis), M: 20 % von 25,00 €
    expect(sale.prices.get(s.small)).toEqual({ price: 1440, reference: 1800 });
    expect(sale.prices.get(s.medium)).toEqual({ price: 2000, reference: 2500 });
    const listed = await s.inTenant((tx) =>
      tx
        .select({ price: variants.priceGross })
        .from(variants)
        .where(eq(variants.productId, s.productId)),
    );
    expect(listed.map((v) => v.price).sort()).toEqual([2000, 2500]);

    const lines = await cartPrices(s);
    expect(lines[s.small]).toMatchObject({
      priceGross: 1440,
      listPrice: 2000,
      sale: { percent: 20, endsOn: addDays(today, 3), reference: 1800 },
    });
    expect(lines[s.medium]!.priceGross).toBe(2000);

    // Kachel: „ab“-Preis mit Rabatt, Badge und Tiefstpreis der günstigsten Variante
    const [card] = await s.inTenant((tx) => listStorefrontProducts(tx));
    expect(card).toMatchObject({
      minPrice: 1440,
      maxPrice: 2000,
      sale: { percent: 20, reference: 1800 },
    });
    // Preisfilter und Feed sehen den Rabattpreis
    expect(await s.inTenant((tx) => listStorefrontProducts(tx, { maxPrice: 1500 }))).toHaveLength(
      1,
    );
    const [feed] = await s.inTenant((tx) => listFeedProducts(tx));
    expect(feed!.variants.find((v) => v.id === s.small)!.sale).toMatchObject({ price: 1440 });

    // Ein zweiter Rabatt auf denselben Artikel geht nicht
    await expect(
      s.inTenant((tx) =>
        startSale(tx, s.tenant, {
          productId: s.productId,
          percent: 10,
          endsOn: addDays(today, 3),
          userId: null,
        }),
      ),
    ).rejects.toThrow("läuft schon");
    // Solange er läuft, ist der Artikel kein Restposten-Kandidat
    await s.inTenant((tx) =>
      tx
        .update(products)
        .set({ remnant: true, remnantPercent: 30 })
        .where(eq(products.id, s.productId)),
    );
    expect(await s.inTenant((tx) => remnantCandidates(tx))).toHaveLength(0);

    // Beenden: sofort wieder der normale Preis – der Rabattpreis zählt aber 30 Tage als Tiefstpreis
    expect(await s.inTenant((tx) => endSale(tx, sale.id, "manual"))).toBe(true);
    const after = await cartPrices(s);
    expect(after[s.medium]).toMatchObject({ priceGross: 2500, sale: null });
    const lowest = await s.inTenant((tx) => lowestPrices(tx, [s.small, s.medium]));
    expect(lowest.get(s.medium)).toBe(2000);
    expect(lowest.get(s.small)).toBe(1440);
    expect((await s.inTenant((tx) => listStorefrontProducts(tx)))[0]!.sale).toBeNull();
  });

  it("endet von selbst um Mitternacht nach dem letzten Tag", async () => {
    const s = await setup();
    const sale = await s.inTenant((tx) =>
      startSale(tx, s.tenant, { productId: s.productId, percent: 10, endsOn: today, userId: null }),
    );
    const end = saleEndsAt(today);
    expect(berlinParts(end)).toMatchObject({ date: addDays(today, 1), hour: 0 });
    expect(
      (await s.inTenant((tx) => activeSales(tx, [s.productId], new Date(end.getTime() - 1000))))
        .size,
    ).toBe(1);
    expect((await s.inTenant((tx) => activeSales(tx, [s.productId], end))).size).toBe(0);
    expect(sale.endsOn).toBe(today);
  });

  it("die App kann Rabatte nur beenden, nicht ändern oder löschen; andere Firmen sehen sie nicht", async () => {
    const s = await setup();
    const other = await setup();
    const sale = await s.inTenant((tx) =>
      startSale(tx, s.tenant, { productId: s.productId, percent: 15, endsOn: today, userId: null }),
    );
    await expect(
      s.inTenant((tx) =>
        tx.update(productSales).set({ percent: 50 }).where(eq(productSales.id, sale.id)),
      ),
    ).rejects.toThrow();
    await expect(
      s.inTenant((tx) => tx.delete(productSalePrices).where(eq(productSalePrices.saleId, sale.id))),
    ).rejects.toThrow();
    await expect(
      s.inTenant((tx) =>
        tx.update(productSalePrices).set({ price: 1 }).where(eq(productSalePrices.saleId, sale.id)),
      ),
    ).rejects.toThrow();
    expect(await other.inTenant((tx) => tx.select().from(productSales))).toHaveLength(0);
    expect(await other.inTenant((tx) => tx.select().from(productSalePrices))).toHaveLength(0);
  });

  it("im KI Automat: selbst anlegen, live, Banner mit Ende, Ende von Hand, Ergebnis", async () => {
    const s = await setup();
    const now = new Date();
    const { date, hour } = berlinParts(now);
    const input = {
      target: { kind: "sale" as const, productId: s.productId },
      percent: 25,
      liveDay: date,
      liveHour: hour,
      endsOn: addDays(date, 5),
    };
    await expect(
      createManualRun(app, s.tenant, standard, { ...input, percent: 95 }, s.userId, now),
    ).rejects.toThrow("Rabatt");
    const manual = await createManualRun(app, s.tenant, standard, input, s.userId, now);
    expect(manual).toMatchObject({
      status: "approved",
      kind: "sale",
      origin: "manual",
      variantId: s.small,
    });
    expect(manual.decision).toMatchObject({ percent: 25, offerPrice: 1350, listPrice: 1800 });
    await expect(createManualRun(app, s.tenant, standard, input, s.userId, now)).rejects.toThrow(
      "schon ein offenes Angebot",
    );

    await s.inTenant((tx) => advanceRuns(tx, s.tenant, now));
    const live = (await s.inTenant((tx) => getRun(tx, manual.id)))!;
    expect(live.status).toBe("live");
    expect(live.saleId).not.toBeNull();
    expect((await cartPrices(s))[s.small]!.priceGross).toBe(1350);
    const view = await s.inTenant((tx) => campaignForRun(tx, manual.id));
    expect(view).toMatchObject({
      kind: "sale",
      live: true,
      content: {
        percent: 25,
        offerPrice: 1350,
        listPrice: 1800,
        bestBefore: null,
        saleEndsOn: addDays(date, 5),
      },
    });

    await s.inTenant((tx) => endSaleRun(tx, s.tenant, manual.id, s.userId));
    const ended = (await s.inTenant((tx) => getRun(tx, manual.id)))!;
    expect(ended.status).toBe("ended");
    expect(ended.result).toMatchObject({ sold: 0, rest: 16 });
    expect((await cartPrices(s))[s.small]!.priceGross).toBe(2000);
    const log = (await s.inTenant((tx) => listAutomationLog(tx))).map((l) => l.message);
    expect(
      log.some((m) => m.startsWith("Angebot selbst angelegt (befristeter Rabatt): Gartenschere")),
    ).toBe(true);
    expect(log.some((m) => m.startsWith("Live: befristeter Rabatt auf Gartenschere"))).toBe(true);
  });

  it("Lauf endet nach dem letzten Tag; „Alles anhalten“ beendet einen laufenden Rabatt sofort", async () => {
    const s = await setup();
    const now = new Date();
    const { date, hour } = berlinParts(now);
    const first = await createManualRun(
      app,
      s.tenant,
      standard,
      {
        target: { kind: "sale", productId: s.productId },
        percent: 10,
        liveDay: date,
        liveHour: hour,
        endsOn: date,
      },
      s.userId,
      now,
    );
    await s.inTenant((tx) => advanceRuns(tx, s.tenant, now));
    expect((await s.inTenant((tx) => getRun(tx, first.id)))!.status).toBe("live");
    // Nach Mitternacht: der Lauf ist vorbei, ohne dass jemand etwas zurücksetzt
    await s.inTenant((tx) =>
      advanceRuns(tx, s.tenant, new Date(saleEndsAt(date).getTime() + HOUR)),
    );
    expect((await s.inTenant((tx) => getRun(tx, first.id)))!.status).toBe("ended");

    // Andere Firma: Rabatt läuft, dann „Alles anhalten“
    const t = await setup();
    const second = await createManualRun(
      app,
      t.tenant,
      standard,
      {
        target: { kind: "sale", productId: t.productId },
        percent: 10,
        liveDay: date,
        liveHour: hour,
        endsOn: addDays(date, 2),
      },
      t.userId,
      now,
    );
    await t.inTenant((tx) => advanceRuns(tx, t.tenant, now));
    expect((await t.inTenant((tx) => activeSales(tx, [t.productId]))).size).toBe(1);
    await t.inTenant((tx) => pauseAutomation(tx, t.tenant, t.userId));
    expect((await t.inTenant((tx) => getRun(tx, second.id)))!.status).toBe("stopped");
    expect((await t.inTenant((tx) => activeSales(tx, [t.productId]))).size).toBe(0);
  });
});
