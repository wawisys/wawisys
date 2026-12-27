import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday } from "./batch-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { refreshBatchExpiry, setBatchBlocked } from "./queries/batches.js";
import {
  addOfferToCart,
  addToCart,
  CartError,
  confirmOfferPrice,
  createCart,
  getCart,
  offerToRegular,
  setCartQuantity,
} from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  activeOffers,
  endBatchOffer,
  getOffer,
  OfferError,
  offersForBatch,
  startBatchOffer,
} from "./queries/offers.js";
import { cancelOrder, OrderError, placeOrder } from "./queries/orders.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  batchOffers,
  orderItems,
  products,
  shops,
  stockBatches,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/* Angebot je Charge (KI Automat Sprint 2): Reservierung, Preis, Warenkorb, Kasse, Ende, RLS. */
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

async function setup(taxRate = 7) {
  const userId = randomUUID();
  const label = `angebot-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  const variant = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Butterkekse",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `KEKS-${run}-${label}`, ean: null, priceGross: 349, taxRate },
      ],
    });
    return (await getProduct(tx, id))!.variants[0]!.id;
  });
  return { tenant, inTenant, shopId: shop!.id, variant, userId };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function receive(s: Setup, quantity: number, number: string, bestBefore: string) {
  await s.inTenant((tx) =>
    bookStock(tx, s.tenant, {
      variantId: s.variant,
      quantity,
      reason: "receipt",
      batch: { number, bestBefore },
    }),
  );
  const [row] = await s.inTenant((tx) =>
    tx.select({ id: stockBatches.id }).from(stockBatches).where(eq(stockBatches.number, number)),
  );
  return row!.id;
}

const shopStock = async (s: Setup) =>
  (await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant);

const batchStock = async (s: Setup, id: string) =>
  (
    await s.inTenant((tx) =>
      tx.select({ onHand: stockBatches.onHand }).from(stockBatches).where(eq(stockBatches.id, id)),
    )
  )[0]!.onHand;

const order = (s: Setup, cartId: string) =>
  s.inTenant((tx) =>
    placeOrder(tx, {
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
    }),
  );

async function offerCart(s: Setup, offerId: string, quantity: number) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addOfferToCart(tx, s.tenant, cartId, offerId, quantity);
    return cartId;
  });
}

describe("Angebot je Charge", () => {
  it("reserviert die Charge, verkauft sie nur zum Angebotspreis und aus genau dieser Charge", async () => {
    const s = await setup();
    const soon = await receive(s, 4, "K-1", addDays(today, 40));
    const later = await receive(s, 10, "K-2", addDays(today, 120));
    expect(await shopStock(s)).toBe(14);

    const offer = await s.inTenant((tx) =>
      startBatchOffer(tx, s.tenant, { batchId: soon, userId: s.userId }),
    );
    expect(offer).toMatchObject({ percent: 20, stock: 4, active: true });
    expect(offer.endsOn).toBe(addDays(today, 40 - 17));
    // Die Charge zählt nicht mehr im normalen Bestand
    expect(await shopStock(s)).toBe(10);
    expect((await s.inTenant((tx) => activeOffers(tx, [s.variant]))).get(s.variant)?.id).toBe(
      offer.id,
    );

    // Normaler Kauf nimmt die spätere Charge, obwohl die frühere ein früheres MHD hat
    const normal = await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, s.variant, 2);
      return cartId;
    });
    await order(s, normal);
    expect(await batchStock(s, soon)).toBe(4);
    expect(await batchStock(s, later)).toBe(8);

    // Angebot: eigene Position, 349 − 20 % = 279 (abgerundet), begrenzt auf die Charge
    const cartId = await s.inTenant(async (tx) => {
      const id = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, id, s.variant, 1);
      const added = await addOfferToCart(tx, s.tenant, id, offer.id, 9);
      expect(added).toMatchObject({ quantity: 4, clamped: true });
      return id;
    });
    const cart = (await s.inTenant((tx) => getCart(tx, cartId, s.shopId)))!;
    expect(cart.lines).toHaveLength(2);
    const line = cart.lines.find((l) => l.offer)!;
    expect(line).toMatchObject({ priceGross: 279, listPrice: 349, stock: 4, quantity: 4 });
    expect(line.offer).toMatchObject({ percent: 20, problem: null, batchId: soon });
    expect(line.subscriptionProblem).toBeNull();
    await s.inTenant((tx) => setCartQuantity(tx, cartId, s.variant, 3, null, offer.id));

    const placed = await order(s, cartId);
    const items = await s.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, placed.id)),
    );
    const offerItem = items.find((i) => i.batchOfferId)!;
    expect(offerItem).toMatchObject({ unitPrice: 279, quantity: 3, batchOfferId: offer.id });
    expect(offerItem.label).toContain("Angebot, MHD");
    expect(items.find((i) => !i.batchOfferId)).toMatchObject({ unitPrice: 349, quantity: 1 });
    expect(await batchStock(s, soon)).toBe(1);
    expect(await batchStock(s, later)).toBe(7);
    // Der normale Bestand bleibt ohne die Angebots-Charge
    expect(await shopStock(s)).toBe(7);

    // Storno: zurück in die Charge, die weiter im Angebot ist
    await s.inTenant((tx) => cancelOrder(tx, s.tenant, placed.id));
    expect(await batchStock(s, soon)).toBe(4);
    expect(await shopStock(s)).toBe(8);

    // Von Hand beenden: die Charge zählt wieder normal
    await s.inTenant((tx) => endBatchOffer(tx, offer.id));
    expect(await shopStock(s)).toBe(12);
    const ended = await s.inTenant((tx) => getOffer(tx, offer.id));
    expect(ended).toMatchObject({ active: false, endReason: "manual" });
    expect(await s.inTenant((tx) => offersForBatch(tx, soon))).toHaveLength(1);
  });

  it("prüft Charge, Zeitpunkt und ein Angebot je Artikel", async () => {
    const s = await setup();
    const late = await receive(s, 3, "Z-1", addDays(today, 16));
    const ok = await receive(s, 3, "Z-2", addDays(today, 60));
    const other = await receive(s, 3, "Z-3", addDays(today, 90));
    const start = (batchId: string, extra: object = {}) =>
      s.inTenant((tx) => startBatchOffer(tx, s.tenant, { batchId, ...extra }));

    await expect(start(late)).rejects.toThrow(/Zu spät/);
    await expect(start(ok, { steps: [{ percent: 95, daysLeft: null }] })).rejects.toThrow(
      OfferError,
    );
    await s.inTenant((tx) => setBatchBlocked(tx, other, true));
    await expect(start(other)).rejects.toThrow(/gesperrt/);
    await s.inTenant((tx) => setBatchBlocked(tx, other, false));

    // Eigene Stufen und Ende
    const offer = await start(ok, {
      steps: [{ percent: 25, daysLeft: null }],
      endDays: 30,
    });
    expect(offer).toMatchObject({ percent: 25, endsOn: addDays(today, 30) });
    await expect(start(other)).rejects.toThrow(/schon ein Angebot/);

    // Verbrauchsdatum: kein MHD-Angebot
    await s.inTenant((tx) => endBatchOffer(tx, offer.id));
    await s.inTenant((tx) =>
      tx
        .update(products)
        .set({ expiryType: "use_by" })
        .where(sql`${products.id} = (select product_id from ${variants} where id = ${s.variant})`),
    );
    await expect(start(other)).rejects.toThrow(/Verbrauchsdatum/);
  });

  it("Preis geändert: neu bestätigen; Angebot beendet: Kasse gesperrt, normal übernehmen", async () => {
    const s = await setup(19);
    const soon = await receive(s, 5, "P-1", addDays(today, 40));
    await receive(s, 5, "P-2", addDays(today, 200));
    const offer = await s.inTenant((tx) => startBatchOffer(tx, s.tenant, { batchId: soon }));
    const cartId = await offerCart(s, offer.id, 2);

    // Listenpreis steigt → der Angebotspreis auch: nicht ohne Bestätigung bestellen
    await owner.update(variants).set({ priceGross: 499 }).where(eq(variants.id, s.variant));
    let line = (await s.inTenant((tx) => getCart(tx, cartId, s.shopId)))!.lines[0]!;
    expect(line.priceGross).toBe(399);
    expect(line.offer?.problem).toBe("price_changed");
    await expect(order(s, cartId)).rejects.toThrow(/neu bestätigen/);
    await s.inTenant((tx) => confirmOfferPrice(tx, cartId, offer.id, 399));
    line = (await s.inTenant((tx) => getCart(tx, cartId, s.shopId)))!.lines[0]!;
    expect(line.offer?.problem).toBeNull();

    // Angebot endet, während die Ware im Korb liegt
    await s.inTenant((tx) => endBatchOffer(tx, offer.id));
    line = (await s.inTenant((tx) => getCart(tx, cartId, s.shopId)))!.lines[0]!;
    expect(line.offer?.problem).toBe("ended");
    await expect(order(s, cartId)).rejects.toThrow(/Angebot ist beendet/);
    await expect(offerCart(s, offer.id, 1)).rejects.toThrow(CartError);
    // Zum normalen Preis übernehmen
    await s.inTenant((tx) => offerToRegular(tx, s.tenant, cartId, offer.id));
    const lines = (await s.inTenant((tx) => getCart(tx, cartId, s.shopId)))!.lines;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ offer: null, priceGross: 499, quantity: 2 });
    const placed = await order(s, cartId);
    expect(placed.subtotal).toBe(998);
  });

  it("die letzten Stück: zwei Kassen gleichzeitig – nur eine bekommt sie", async () => {
    const s = await setup();
    const soon = await receive(s, 2, "L-1", addDays(today, 40));
    await receive(s, 10, "L-2", addDays(today, 200));
    const offer = await s.inTenant((tx) => startBatchOffer(tx, s.tenant, { batchId: soon }));
    const a = await offerCart(s, offer.id, 2);
    const b = await offerCart(s, offer.id, 2);
    const results = await Promise.allSettled([order(s, a), order(s, b)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toBeInstanceOf(OrderError);
    expect(await batchStock(s, soon)).toBe(0);
    // Die normale Charge bleibt unberührt
    expect(await shopStock(s)).toBe(10);
    expect((await s.inTenant((tx) => getOffer(tx, offer.id)))?.endReason).toBe("sold_out");
  });

  it("endet nach Zeit über den stündlichen Abgleich; RLS und keine Löschung durch die App", async () => {
    const s = await setup();
    const soon = await receive(s, 3, "E-1", addDays(today, 40));
    const offer = await s.inTenant((tx) => startBatchOffer(tx, s.tenant, { batchId: soon }));
    expect(await shopStock(s)).toBe(0);
    // Letzter Verkaufstag gestern
    const yesterday = addDays(today, -1);
    await owner.update(batchOffers).set({ endsOn: yesterday }).where(eq(batchOffers.id, offer.id));
    await owner
      .update(stockBatches)
      .set({ offerUntil: yesterday })
      .where(eq(stockBatches.id, soon));
    await s.inTenant((tx) => refreshBatchExpiry(tx));
    expect(await shopStock(s)).toBe(3);
    expect((await s.inTenant((tx) => activeOffers(tx, [s.variant]))).size).toBe(0);
    expect((await s.inTenant((tx) => getOffer(tx, offer.id)))?.endReason).toBe("expired");

    // Andere Firma sieht nichts; die App darf Angebote nicht löschen
    const t = await setup();
    expect(await t.inTenant((tx) => tx.select().from(batchOffers))).toHaveLength(0);
    await expect(
      s.inTenant((tx) => tx.delete(batchOffers).where(eq(batchOffers.id, offer.id))),
    ).rejects.toThrow();
  });
});
