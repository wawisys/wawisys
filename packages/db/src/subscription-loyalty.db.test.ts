import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { markOrderPaid, placeOrder } from "./queries/orders.js";
import { setPlanAssignments, updateSellingPlan } from "./queries/selling-plans.js";
import { bookStock } from "./queries/stock.js";
import {
  orderItems,
  sellingPlans,
  shops,
  subscriptionContracts,
  tenants,
  user,
  variants,
} from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import type { PlanGift } from "./subscription-rules.js";

/* Kundenbindung (Sprint S6 Schritt 2): Mehrartikel-Rabatt und Gratis-Geschenk. */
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
const world = worldFactory(app, run, created);
const HOUR = 60 * 60 * 1000;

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

type World = Awaited<ReturnType<typeof world>>;

/** Weiterer Artikel mit Bestand; gibt die Variante zurück */
async function product(w: World, title: string, price: number, stock: number) {
  return w.inTenant(async (tx) => {
    const id = await saveProduct(tx, w.tenant, {
      title,
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `${title}-${run}`, ean: null, priceGross: price, taxRate: 7 },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    if (stock > 0)
      await bookStock(tx, w.tenant, { variantId: variant, quantity: stock, reason: "receipt" });
    return { productId: id, variant };
  });
}

/** Plan der Welt ändern (Mehrartikel-Rabatt, Geschenk) */
async function changePlan(
  w: World,
  change: { multiDiscount?: unknown; gift?: Omit<PlanGift, "title"> },
) {
  const planId = w.contract.sellingPlanId!;
  return w.inTenant(async (tx) => {
    const [plan] = await tx.select().from(sellingPlans).where(eq(sellingPlans.id, planId));
    const p = plan!;
    await updateSellingPlan(tx, planId, {
      name: p.name,
      intervalUnit: p.intervalUnit,
      intervalCount: p.intervalCount,
      discount: p.discount,
      discountSteps: p.discountSteps,
      minDeliveries: p.minDeliveries,
      maxDeliveries: p.maxDeliveries,
      setupFee: p.setupFee,
      minOrderValue: p.minOrderValue,
      shipping: p.shipping,
      active: p.active,
      multiDiscount: p.multiDiscount,
      gift: p.gift,
      ...change,
    } as Parameters<typeof updateSellingPlan>[2]);
    const [after] = await tx.select().from(sellingPlans).where(eq(sellingPlans.id, planId));
    return after!;
  });
}

const giftItems = (w: World, orderId: string) =>
  w.inTenant((tx) =>
    tx
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.gift, true))),
  );

describe("Mehrartikel-Rabatt", () => {
  it("ab 2 Artikeln im selben Abo 20 % statt 10 % – im Korb und in der Verlängerung", async () => {
    const w = await world({ prepayment: true });
    const tee = await product(w, "Tee", 990, 20);
    const [espresso] = await w.inTenant((tx) =>
      tx.select().from(variants).where(eq(variants.id, w.variant)),
    );
    await w.inTenant((tx) =>
      setPlanAssignments(tx, w.tenant, w.contract.sellingPlanId!, {
        productIds: [espresso!.productId, tee.productId],
        variantIds: [],
        categoryIds: [],
      }),
    );
    await changePlan(w, {
      multiDiscount: { minLines: 2, discount: { type: "percent", value: 20 } },
    });
    const prices = await w.inTenant(async (tx) => {
      const [shop] = await tx.select().from(shops);
      const cartId = await createCart(tx, w.tenant, shop!.id);
      await addToCart(tx, w.tenant, cartId, w.variant, 1, w.contract.sellingPlanId);
      const one = (await getCart(tx, cartId, shop!.id))!.lines.map((l) => l.priceGross);
      await addToCart(tx, w.tenant, cartId, tee.variant, 1, w.contract.sellingPlanId);
      const two = (await getCart(tx, cartId, shop!.id))!.lines.map((l) => l.priceGross);
      return { one, two };
    });
    expect(prices.one).toEqual([1341]);
    // Beide Positionen in derselben Transaktion angelegt: Reihenfolge im Korb nicht festgelegt
    expect(prices.two.toSorted((a, b) => a - b)).toEqual([792, 1192]);
  });
});

describe("Gratis-Geschenk", () => {
  it("liegt in Lieferung 3 – als 0-€-Position mit Lagerbuchung, im Verlauf vermerkt", async () => {
    const w = await world({ prepayment: true });
    const probe = await product(w, "Probierpaket", 590, 5);
    const plan = await changePlan(w, {
      gift: { variantId: probe.variant, quantity: 1, delivery: 3 },
    });
    expect(plan.gift).toMatchObject({ title: "Probierpaket", delivery: 3 });
    // Das laufende Abo bekommt die neuen Bedingungen wie beim Intervallwechsel
    await owner
      .update(subscriptionContracts)
      .set({ terms: sql`terms || jsonb_build_object('gift', ${JSON.stringify(plan.gift)}::jsonb)` })
      .where(eq(subscriptionContracts.id, w.contract.id));

    const deliver = async () => {
      const c = await w.reload();
      const result = await w.plan(new Date(c.nextAt!.getTime() + HOUR));
      const orderId = result.invoices[0]!;
      await w.inTenant((tx) => markOrderPaid(tx, w.tenant, orderId));
      return orderId;
    };
    const second = await deliver();
    expect(await giftItems(w, second)).toEqual([]);
    const third = await deliver();
    expect(await giftItems(w, third)).toEqual([
      expect.objectContaining({ title: "Probierpaket", unitPrice: 0, lineTotal: 0, quantity: 1 }),
    ]);
    const stock = await w.inTenant(
      async (tx) =>
        (
          await tx.execute<{ n: number }>(
            sql`select on_hand as n from stock_levels where variant_id = ${probe.variant}`,
          )
        )[0]!.n,
    );
    expect(stock).toBe(4);
    expect(await w.events()).toContain("gift_added");
  });

  it("ohne Bestand fehlt nur das Geschenk – die Lieferung kommt trotzdem", async () => {
    const w = await world({ prepayment: true });
    const probe = await product(w, "Probierpaket", 590, 0);
    const plan = await changePlan(w, {
      gift: { variantId: probe.variant, quantity: 1, delivery: 2 },
    });
    await owner
      .update(subscriptionContracts)
      .set({ terms: sql`terms || jsonb_build_object('gift', ${JSON.stringify(plan.gift)}::jsonb)` })
      .where(eq(subscriptionContracts.id, w.contract.id));
    const c = await w.reload();
    const result = await w.plan(new Date(c.nextAt!.getTime() + HOUR));
    expect(result.invoices).toHaveLength(1);
    expect(await giftItems(w, result.invoices[0]!)).toEqual([]);
    expect(await w.events()).toContain("gift_missing");
  });

  it("zur ersten Lieferung: Geschenk in der Bestellung aus der Kasse, nicht Teil des Abos", async () => {
    const w = await world({ prepayment: true });
    const probe = await product(w, "Probierpaket", 590, 5);
    await changePlan(w, { gift: { variantId: probe.variant, quantity: 2, delivery: 1 } });
    const order = await w.inTenant(async (tx) => {
      const [shop] = await tx.select().from(shops);
      const cartId = await createCart(tx, w.tenant, shop!.id);
      await addToCart(tx, w.tenant, cartId, w.variant, 1, w.contract.sellingPlanId);
      return placeOrder(tx, {
        tenantId: w.tenant,
        shopId: shop!.id,
        cartId,
        email: `geschenk-${run}@example.com`,
        phone: null,
        billingAddress: w.contract.billingAddress,
        shippingAddress: w.contract.shippingAddress,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
        awaitPayment: false,
        allowSubscriptions: true,
      });
    });
    expect(await giftItems(w, order.id)).toEqual([
      expect.objectContaining({ quantity: 2, unitPrice: 0, subscriptionTerms: null }),
    ]);
    expect(order.subtotal).toBe(1341);
  });
});
