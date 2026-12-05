import { randomUUID } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { boxMonth } from "./box-rules.js";
import { BoxError, saveBoxMonth, setProductBox } from "./queries/boxes.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { createCategory, getProduct, saveProduct } from "./queries/catalog.js";
import { cancelOrder, markOrderPaid, placeOrder } from "./queries/orders.js";
import {
  createSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
  setPlanAssignments,
} from "./queries/selling-plans.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { contractsForOrder } from "./queries/subscription-contracts.js";
import { changeBoxSelection, PortalError } from "./queries/subscription-portal.js";
import { planRenewals } from "./queries/subscription-renewals.js";
import { createTenant } from "./queries/tenants.js";
import { orderItems, orders, shops, subscriptionLines, tenants, user } from "./schema/index.js";

/* Abo-Boxen (Sprint S7 Schritt 3). */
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
const HOUR = 60 * 60 * 1000;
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

/** Firma mit drei Kaffeesorten (je 10 Stück), einer Box und einem Monatsplan, Rechnungsmodus */
async function setup(box: "pick" | "curated") {
  const userId = randomUUID();
  const label = `box-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return inTenant(async (tx) => {
    const [shop] = await tx.select().from(shops);
    const kaffee = await createCategory(tx, tenant, "Kaffee");
    const sorts: string[] = [];
    for (const name of ["Espresso", "Crema", "Decaf"]) {
      const id = await saveProduct(tx, tenant, {
        title: name,
        description: "",
        categoryId: kaffee.id,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${name}-${label}-${run}`,
            ean: null,
            priceGross: 900,
            taxRate: 7,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
      sorts.push(variant);
    }
    const boxId = await saveProduct(tx, tenant, {
      title: box === "pick" ? "3 Sorten nach Wahl" : "Kaffee des Monats",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `BOX-${label}-${run}`, ean: null, priceGross: 2400, taxRate: 7 },
      ],
    });
    const boxVariant = (await getProduct(tx, boxId))!.variants[0]!.id;
    await setProductBox(
      tx,
      boxId,
      box === "pick" ? { kind: "pick", categoryId: kaffee.id, count: 3 } : { kind: "curated" },
    );
    await saveSubscriptionSettings(tx, tenant, {
      ...DEFAULT_SUBSCRIPTION_SETTINGS,
      enabled: true,
      invoiceMode: true,
    });
    const planId = await createSellingPlan(tx, tenant, {
      name: "Jeden Monat",
      active: true,
      intervalUnit: "month",
      intervalCount: 1,
      discount: { type: "none" },
      discountSteps: [],
      minDeliveries: null,
      maxDeliveries: null,
      setupFee: 0,
      minOrderValue: null,
      shipping: "normal",
    });
    await setPlanAssignments(tx, tenant, planId, {
      productIds: [boxId],
      variantIds: [],
      categoryIds: [],
    });
    return { tenant, inTenant, shopId: shop!.id, sorts, boxId, boxVariant, planId };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function order(s: Setup, picks: { variantId: string; quantity: number }[] | null) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.boxVariant, 1, s.planId, picks);
    const placed = await placeOrder(tx, {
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
      allowSubscriptions: true,
    });
    await markOrderPaid(tx, s.tenant, placed.id);
    return placed;
  });
}

const stock = (s: Setup) => s.inTenant((tx) => stockForVariants(tx, s.sorts));

describe("Box „3 Sorten nach Wahl“", () => {
  it("bucht den gewählten Inhalt, nicht die Box; im Portal neu zusammenstellen", async () => {
    const s = await setup("pick");
    const [espresso, crema, decaf] = s.sorts as [string, string, string];
    // Falsche Anzahl: abgelehnt
    await expect(
      s.inTenant(async (tx) => {
        const cartId = await createCart(tx, s.tenant, s.shopId);
        await addToCart(tx, s.tenant, cartId, s.boxVariant, 1, s.planId, [
          { variantId: espresso, quantity: 2 },
        ]);
      }),
    ).rejects.toThrow(BoxError);

    const first = await order(s, [
      { variantId: espresso, quantity: 2 },
      { variantId: crema, quantity: 1 },
    ]);
    expect(first.total).toBe(2400 + 490);
    const [item] = await s.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, first.id)),
    );
    expect(item!.label).toBe("2 × Espresso, 1 × Crema");
    expect(Object.fromEntries(await stock(s))).toEqual({ [espresso]: 8, [crema]: 9, [decaf]: 10 });

    // Portal: für die nächste Lieferung Decaf statt Crema
    const [contract] = await s.inTenant((tx) => contractsForOrder(tx, first.id));
    const [line] = await s.inTenant((tx) =>
      tx.select().from(subscriptionLines).where(eq(subscriptionLines.contractId, contract!.id)),
    );
    await expect(
      s.inTenant((tx) =>
        changeBoxSelection(tx, s.tenant, contract!.email, contract!.number, line!.id, [
          { variantId: decaf, quantity: 1 },
        ]),
      ),
    ).rejects.toThrow(PortalError);
    await s.inTenant((tx) =>
      changeBoxSelection(tx, s.tenant, contract!.email, contract!.number, line!.id, [
        { variantId: espresso, quantity: 1 },
        { variantId: decaf, quantity: 2 },
      ]),
    );
    await s.inTenant((tx) =>
      planRenewals(tx, s.tenant, new Date(contract!.nextAt!.getTime() + HOUR)),
    );
    const [renewal] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.subscriptionContractId, contract!.id)),
    );
    const [renewed] = await s.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, renewal!.id)),
    );
    expect(renewed!.label).toBe("1 × Espresso, 2 × Decaf");
    expect(Object.fromEntries(await stock(s))).toEqual({ [espresso]: 7, [crema]: 9, [decaf]: 8 });

    // Storno bucht den Inhalt zurück
    await s.inTenant((tx) => cancelOrder(tx, s.tenant, renewal!.id));
    expect(Object.fromEntries(await stock(s))).toEqual({ [espresso]: 8, [crema]: 9, [decaf]: 10 });
  });
});

describe("Kuratierte Box", () => {
  it("packt den Inhalt des Liefermonats; ohne Plan nicht bestellbar", async () => {
    const s = await setup("curated");
    const [espresso, crema, decaf] = s.sorts as [string, string, string];
    const now = new Date();
    const cart = await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, s.boxVariant, 1, s.planId).catch(() => null);
      return getCart(tx, cartId, s.shopId);
    });
    // Ohne Monatsinhalt: kein Bestand, nicht in den Korb
    expect(cart!.lines).toHaveLength(0);

    await s.inTenant((tx) =>
      saveBoxMonth(tx, s.tenant, s.boxId, boxMonth(now), [
        { variantId: espresso, quantity: 1 },
        { variantId: crema, quantity: 1 },
      ]),
    );
    const first = await order(s, null);
    const [contract] = await s.inTenant((tx) => contractsForOrder(tx, first.id));
    await s.inTenant((tx) =>
      saveBoxMonth(tx, s.tenant, s.boxId, boxMonth(contract!.nextAt!), [
        { variantId: decaf, quantity: 3 },
      ]),
    );
    // Verlängerung im nächsten Monat: dessen Inhalt
    await s.inTenant((tx) =>
      planRenewals(tx, s.tenant, new Date(contract!.nextAt!.getTime() + HOUR)),
    );
    const items = await s.inTenant((tx) =>
      tx
        .select({ label: orderItems.label, orderId: orderItems.orderId })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .where(eq(orders.email, `kunde-${run}@example.com`))
        .orderBy(asc(orders.number)),
    );
    expect(items.map((i) => i.label)).toEqual(["1 × Espresso, 1 × Crema", "3 × Decaf"]);
    expect(Object.fromEntries(await stock(s))).toEqual({ [espresso]: 9, [crema]: 9, [decaf]: 7 });
  });
});
