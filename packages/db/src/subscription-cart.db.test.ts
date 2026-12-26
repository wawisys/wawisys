import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  addToCart,
  CartError,
  createCart,
  getCart,
  listShippingZones,
  setCartPlan,
  setCartQuantity,
  updateShippingZone,
} from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { getOrder, OrderError, placeOrder, restoreCart } from "./queries/orders.js";
import {
  createSellingPlan,
  deleteSellingPlan,
  saveSubscriptionSettings,
  setPlanAssignments,
  setProductSubscriptionOnly,
  updateSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  type SellingPlanInput,
} from "./queries/selling-plans.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { cartItems, orderItems, shops, tenants, user } from "./schema/index.js";

/* Warenkorb und erste Bestellung mit Abo-Positionen (Sprint S2) gegen wawisys_test, als App-Rolle. */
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
let shopId = "";
let otherShopId = "";
let coffeeProduct = "";
let coffee = "";
let mug = "";
let fourWeeks = "";
let monthly = "";

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

const plan = (overrides: Partial<SellingPlanInput> = {}): SellingPlanInput => ({
  name: "Alle 4 Wochen",
  active: true,
  intervalUnit: "week",
  intervalCount: 4,
  discount: { type: "percent", value: 10 },
  discountSteps: [{ from: 4, discount: { type: "percent", value: 15 } }],
  minDeliveries: null,
  maxDeliveries: null,
  setupFee: 0,
  minOrderValue: null,
  shipping: "normal",
  ...overrides,
});

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const newCart = () => inTenant((tx) => createCart(tx, tenant, shopId));
const cart = (id: string) => inTenant(async (tx) => (await getCart(tx, id, shopId))!);

function order(cartId: string, extra: Partial<Parameters<typeof placeOrder>[1]> = {}) {
  return inTenant((tx) =>
    placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: `abo-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "mollie",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: true,
      ...extra,
    }),
  );
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof CartError) return error.code;
    throw error;
  }
}

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("subcart-a");
  other = await makeTenant("subcart-b");
  otherShopId = (await withTenant(app, other, (tx) => tx.select().from(shops)))[0]!.id;
  await inTenant(async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    coffeeProduct = await saveProduct(tx, tenant, {
      title: "Espresso",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `E-${run}`, ean: null, priceGross: 1490, taxRate: 7 }],
    });
    coffee = (await getProduct(tx, coffeeProduct))!.variants[0]!.id;
    const mugProduct = await saveProduct(tx, tenant, {
      title: "Tasse",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `M-${run}`, ean: null, priceGross: 1200, taxRate: 19 }],
    });
    mug = (await getProduct(tx, mugProduct))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: coffee, quantity: 20, reason: "receipt" });
    await bookStock(tx, tenant, { variantId: mug, quantity: 20, reason: "receipt" });
    await saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: true });
    fourWeeks = await createSellingPlan(tx, tenant, plan());
    monthly = await createSellingPlan(
      tx,
      tenant,
      plan({ name: "Jeden Monat", intervalUnit: "month", intervalCount: 1, setupFee: 300 }),
    );
    for (const id of [fourWeeks, monthly]) {
      await setPlanAssignments(tx, tenant, id, {
        productIds: [coffeeProduct],
        variantIds: [],
        categoryIds: [],
      });
    }
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Warenkorb mit Abo", () => {
  it("Einmalkauf und Abo derselben Variante sind getrennte Positionen, Abo mit Rabatt", async () => {
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1));
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 2, fourWeeks));
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, fourWeeks));
    const lines = (await cart(id)).lines;
    expect(
      lines.map((l) => [l.sellingPlanId, l.quantity, l.listPrice, l.priceGross, l.plan?.name]),
    ).toEqual([
      [null, 1, 1490, 1490, undefined],
      // 10 % Rabatt auf die erste Lieferung, kaufmännisch gerundet: 14,90 − 1,49
      [fourWeeks, 3, 1490, 1341, "Alle 4 Wochen"],
    ]);
    expect(lines.every((l) => l.subscriptionProblem === null)).toBe(true);

    // Menge nur der Abo-Position ändern, dann entfernen – der Einmalkauf bleibt
    expect(await inTenant((tx) => setCartQuantity(tx, id, coffee, 5, fourWeeks))).toBe(5);
    expect((await cart(id)).lines.map((l) => l.quantity)).toEqual([1, 5]);
    await inTenant((tx) => setCartQuantity(tx, id, coffee, 0, fourWeeks));
    expect((await cart(id)).lines.map((l) => l.sellingPlanId)).toEqual([null]);
  });

  it("Intervall im Korb wechseln legt Mengen zusammen", async () => {
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 2, fourWeeks));
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, monthly));
    await inTenant((tx) => setCartPlan(tx, tenant, id, coffee, fourWeeks, monthly));
    expect((await cart(id)).lines.map((l) => [l.sellingPlanId, l.quantity])).toEqual([
      [monthly, 3],
    ]);
    // Abo → Einmalkauf
    await inTenant((tx) => setCartPlan(tx, tenant, id, coffee, monthly, null));
    expect((await cart(id)).lines.map((l) => [l.sellingPlanId, l.quantity])).toEqual([[null, 3]]);
  });

  it("lehnt Pläne ab, die nicht gelten, und Einmalkauf bei „nur im Abo“", async () => {
    const id = await newCart();
    // Tasse ist keinem Plan zugeordnet
    expect(await code(inTenant((tx) => addToCart(tx, tenant, id, mug, 1, fourWeeks)))).toBe(
      "plan_unavailable",
    );
    await inTenant((tx) => setProductSubscriptionOnly(tx, coffeeProduct, true));
    expect(await code(inTenant((tx) => addToCart(tx, tenant, id, coffee, 1)))).toBe(
      "subscription_only",
    );
    expect(await code(inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, fourWeeks)))).toBe(
      "ok",
    );
    await inTenant((tx) => setProductSubscriptionOnly(tx, coffeeProduct, false));

    // Abos ausgeschaltet → kein Plan gilt
    await inTenant((tx) => saveSubscriptionSettings(tx, tenant, DEFAULT_SUBSCRIPTION_SETTINGS));
    expect(await code(inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, monthly)))).toBe(
      "plan_unavailable",
    );
    expect((await cart(id)).lines[0]!.subscriptionProblem).toBe("Dieses Abo gibt es nicht mehr");
    await inTenant((tx) =>
      saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: true }),
    );
    expect((await cart(id)).lines[0]!.subscriptionProblem).toBeNull();
  });

  it("andere Firma kann den Plan nicht nutzen", async () => {
    const id = await withTenant(app, other, (tx) => createCart(tx, other, otherShopId));
    await withTenant(app, other, (tx) =>
      saveSubscriptionSettings(tx, other, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: true }),
    );
    // Variante und Plan von A sind für B unsichtbar
    expect(
      await code(withTenant(app, other, (tx) => addToCart(tx, other, id, coffee, 1, fourWeeks))),
    ).toBe("not_found");
    expect(
      await withTenant(app, other, (tx) =>
        tx.insert(cartItems).values({
          cartId: id,
          tenantId: other,
          variantId: coffee,
          sellingPlanId: fourWeeks,
          quantity: 1,
        }),
      ).then(
        () => "eingefügt",
        () => "abgelehnt",
      ),
    ).toBe("abgelehnt");
  });

  it("Mindestbestellwert je Plan zählt alle Positionen im Plan", async () => {
    await inTenant((tx) => updateSellingPlan(tx, fourWeeks, plan({ minOrderValue: 2500 })));
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, fourWeeks));
    // formatPrice trennt Betrag und € mit geschütztem Leerzeichen
    expect((await cart(id)).lines[0]!.subscriptionProblem).toMatch(
      /^Im Abo „Alle 4 Wochen“ mindestens 25,00\s€ je Lieferung$/,
    );
    await expect(order(id)).rejects.toThrow(OrderError);
    await inTenant((tx) => setCartQuantity(tx, id, coffee, 2, fourWeeks));
    expect((await cart(id)).lines[0]!.subscriptionProblem).toBeNull();
    await inTenant((tx) => updateSellingPlan(tx, fourWeeks, plan()));
  });
});

describe("Erste Bestellung mit Abo", () => {
  it("ohne Freigabe der Kasse keine Abo-Bestellung", async () => {
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, fourWeeks));
    await expect(order(id, { allowSubscriptions: false })).rejects.toThrow(
      "Abos können mit dieser Zahlart nicht abgeschlossen werden.",
    );
    // Korb bleibt unberührt
    expect((await cart(id)).lines).toHaveLength(1);
  });

  it("speichert Bedingungen, Einrichtungsgebühr und bucht nur die Ware", async () => {
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 2, monthly));
    await inTenant((tx) => addToCart(tx, tenant, id, mug, 1));
    const before = await inTenant((tx) => stockForVariants(tx, [coffee, mug]));
    const placed = await order(id);
    // 2 × 13,41 € (Abo −10 %) + 12,00 € + 3,00 € Gebühr; mit Einmalkauf normaler Versand 4,90 €
    expect([placed.subtotal, placed.shippingCost, placed.total]).toEqual([4182, 490, 4672]);
    const items = (await inTenant((tx) => getOrder(tx, placed.id)))!.items;
    const byTitle = Object.fromEntries(items.map((i) => [i.title, i]));
    expect(byTitle.Espresso).toMatchObject({
      quantity: 2,
      unitPrice: 1341,
      taxRate: 7,
      sellingPlanId: monthly,
      subscriptionTerms: { name: "Jeden Monat", intervalUnit: "month", setupFee: 300 },
    });
    expect(byTitle.Einrichtungsgebühr).toMatchObject({
      variantId: null,
      label: "Jeden Monat",
      unitPrice: 300,
      taxRate: 7,
      sellingPlanId: monthly,
      subscriptionTerms: null,
    });
    expect(byTitle.Tasse).toMatchObject({ sellingPlanId: null, subscriptionTerms: null });
    const after = await inTenant((tx) => stockForVariants(tx, [coffee, mug]));
    expect(after.get(coffee)! - before.get(coffee)!).toBe(-2);
    expect(after.get(mug)! - before.get(mug)!).toBe(-1);

    // Abgebrochene Zahlung: Abo-Position kommt ins selbe Abo zurück, die Gebühr nicht als Zeile
    const restored = await inTenant((tx) => restoreCart(tx, tenant, shopId, placed.id));
    // Beide Zeilen entstehen in einer Transaktion (gleicher Zeitstempel) – nach Titel vergleichen
    expect(
      (await cart(restored)).lines
        .map((l) => [l.productTitle, l.sellingPlanId, l.quantity])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["Espresso", monthly, 2],
      ["Tasse", null, 1],
    ]);
  });

  it("nur Abo im Korb: Abo-Versand der Zone, gratis bei Plan „Versand gratis“", async () => {
    const zone = (await inTenant((tx) => listShippingZones(tx)))[0]!;
    await inTenant((tx) => updateShippingZone(tx, zone.id, { ...zone, subscriptionPrice: 250 }));
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, fourWeeks));
    expect((await order(id)).shippingCost).toBe(250);

    await inTenant((tx) => updateSellingPlan(tx, fourWeeks, plan({ shipping: "free" })));
    const free = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, free, coffee, 1, fourWeeks));
    expect((await order(free)).shippingCost).toBe(0);
    await inTenant((tx) => updateSellingPlan(tx, fourWeeks, plan()));
  });

  it("gelöschter Plan: fällt aus dem Korb, Bestellungen behalten die Bedingungen", async () => {
    const temp = await inTenant((tx) => createSellingPlan(tx, tenant, plan({ name: "Kurz" })));
    await inTenant((tx) =>
      setPlanAssignments(tx, tenant, temp, {
        productIds: [coffeeProduct],
        variantIds: [],
        categoryIds: [],
      }),
    );
    const id = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, id, coffee, 1, temp));
    const placed = await order(id);
    const waiting = await newCart();
    await inTenant((tx) => addToCart(tx, tenant, waiting, coffee, 1, temp));

    await inTenant((tx) => deleteSellingPlan(tx, temp));
    expect((await cart(waiting)).lines).toEqual([]);
    const [item] = await inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, placed.id)),
    );
    expect(item).toMatchObject({ sellingPlanId: null, subscriptionTerms: { name: "Kurz" } });
    // Wiederherstellen legt sie nicht stillschweigend als Einmalkauf in den Korb
    const restored = await inTenant((tx) => restoreCart(tx, tenant, shopId, placed.id));
    expect((await cart(restored)).lines).toEqual([]);
  });
});
