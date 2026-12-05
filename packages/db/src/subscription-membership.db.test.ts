import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, CartError, createCart, getCart } from "./queries/cart.js";
import {
  createCategory,
  getProduct,
  saveProduct,
  setCategoryMembersOnly,
} from "./queries/catalog.js";
import { listCustomers } from "./queries/customers.js";
import { membershipOf } from "./queries/membership.js";
import { applyPaymentStatus, OrderError, placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { setProductDelivery } from "./queries/boxes.js";
import {
  listSitemap,
  listStorefrontCategories,
  listStorefrontProducts,
} from "./queries/storefront.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import {
  addOneTimeItem,
  pauseSubscription,
  PortalError,
  portalOptions,
} from "./queries/subscription-portal.js";
import { customers, orders, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/* Mitgliedschaften (Sprint S8 Schritt 1 und 2). */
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
const DAY = 24 * HOUR;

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

/** Club-Mitgliedschaft: Espresso-Artikel als „ohne Versand“, monatlich, 15 % für Mitglieder */
const club = () =>
  world({
    delivery: "none",
    quantity: 1,
    plan: {
      name: "Club monatlich",
      intervalUnit: "month",
      intervalCount: 1,
      discount: { type: "none" },
      membership: { percent: 15 },
    },
  });

type World = Awaited<ReturnType<typeof club>>;

const reported = (w: World) =>
  w.inTenant(async (tx) => {
    const [row] = await tx
      .select({ member: customers.member })
      .from(customers)
      .where(eq(customers.email, w.contract.email));
    return row!.member;
  });

describe("Mitgliedschaft", () => {
  it("ohne Versand und Bestand; mit der Zahlung erledigt; Mitglied mit 15 %", async () => {
    const w = await club();
    const [first] = await w.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, w.first.id)),
    );
    expect(first).toMatchObject({ shippingCost: 0, total: 1490, ships: false, status: "shipped" });
    expect(await w.stock()).toBe(50);
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email))).toMatchObject({
      percent: 15,
    });
    // Merkmal am Kunden: sofort gemeldet, in der Liste filterbar
    expect(await reported(w)).toBe(true);
    const members = await w.inTenant((tx) =>
      listCustomers(tx, undefined, 200, 0, { members: true }),
    );
    expect(members.map((c) => c.email)).toEqual([w.contract.email]);

    // Verlängerung: nur die Zahlung, kein Versand
    const c = await w.reload();
    await w.plan(new Date(c.nextAt!.getTime() + HOUR));
    const [renewal] = await w.renewals();
    expect(renewal).toMatchObject({ total: 1490, shippingCost: 0, ships: false });
    await w.inTenant((tx) =>
      applyPaymentStatus(tx, w.tenant, renewal!.id, "paid", { customerId: null, mandateId: null }),
    );
    const [paid] = await w.renewals();
    expect(paid!.status).toBe("shipped");
    expect(await w.stock()).toBe(50);
  });

  it("nach der Kündigung Zugang bis zum Ende der bezahlten Zeit", async () => {
    const w = await club();
    await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika Mustermann",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    // Keine Lieferung mehr offen: bezahlt bis zum Termin, der jetzt entfällt
    const paidUntil = w.contract.nextAt!;
    expect(await w.reload()).toMatchObject({
      status: "cancelled",
      nextAt: null,
      accessUntil: paidUntil,
    });
    // Der Planer beendet das Abo, der Zugang bleibt bis dahin
    const before = new Date(paidUntil.getTime() - DAY);
    await w.plan(before);
    expect(await w.reload()).toMatchObject({ status: "ended", accessUntil: paidUntil });
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email, before))).not.toBeNull();
    expect(await reported(w)).toBe(true);
    // Danach: kein Mitglied mehr; der Planer meldet es
    const after = new Date(paidUntil.getTime() + HOUR);
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email, after))).toBeNull();
    await w.plan(after);
    expect(await reported(w)).toBe(false);
  });

  it("befristet: nach der letzten bezahlten Verlängerung Zugang bis zum nächsten Termin", async () => {
    const w = await world({
      delivery: "none",
      quantity: 1,
      plan: {
        name: "Club 2 Monate",
        intervalUnit: "month",
        intervalCount: 1,
        discount: { type: "none" },
        maxDeliveries: 2,
        membership: { percent: 10 },
      },
    });
    const c = await w.reload();
    await w.plan(new Date(c.nextAt!.getTime() + HOUR));
    const [renewal] = await w.renewals();
    await w.inTenant((tx) =>
      applyPaymentStatus(tx, w.tenant, renewal!.id, "paid", { customerId: null, mandateId: null }),
    );
    const ended = await w.reload();
    expect(ended.status).toBe("ended");
    expect(ended.accessUntil!.getTime()).toBeGreaterThan(c.nextAt!.getTime() + 27 * DAY);
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email))).toMatchObject({
      percent: 10,
    });
  });

  it("pausiert kein Mitglied", async () => {
    const w = await club();
    await w.inTenant((tx) =>
      pauseSubscription(
        tx,
        w.tenant,
        w.contract.email,
        w.contract.number,
        new Date(Date.now() + 45 * DAY),
      ),
    );
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email))).toBeNull();
  });

  it("ein normales Abo macht nicht zum Mitglied", async () => {
    const w = await world();
    expect(await w.inTenant((tx) => membershipOf(tx, w.contract.email))).toBeNull();
    expect(await reported(w)).toBe(false);
  });
});

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

/** Versendeter Artikel für 20,00 € in der Firma der Mitgliedschaft; optional in einer Kategorie */
async function clubCoffee(w: World, options: { membersOnly?: boolean; categoryId?: string } = {}) {
  return w.inTenant(async (tx) => {
    const productId = await saveProduct(tx, w.tenant, {
      title: `Club-Kaffee ${randomUUID().slice(0, 4)}`,
      description: "",
      categoryId: options.categoryId ?? null,
      active: true,
      options: [],
      variants: [
        {
          optionValues: {},
          sku: `CK-${randomUUID().slice(0, 8)}`,
          ean: null,
          priceGross: 2000,
          taxRate: 7,
        },
      ],
    });
    if (options.membersOnly) await setProductDelivery(tx, productId, "ship", true);
    const variant = (await getProduct(tx, productId))!.variants[0]!.id;
    await bookStock(tx, w.tenant, { variantId: variant, quantity: 10, reason: "receipt" });
    return { productId, variant };
  });
}

const order = (w: World, cartId: string, email: string, sessionEmail: string | null) =>
  w.inTenant((tx) =>
    placeOrder(tx, {
      tenantId: w.tenant,
      shopId: w.shopId,
      cartId,
      email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      sessionEmail,
    }),
  );

describe("Mitgliedervorteile (Schritt 2)", () => {
  it("Artikel nur für Mitglieder: Mitglied sieht und kauft ihn mit 15 %, andere nicht", async () => {
    const w = await club();
    const coffee = await clubCoffee(w, { membersOnly: true });
    const member = await w.inTenant((tx) => membershipOf(tx, w.contract.email));
    expect(member).toMatchObject({ percent: 15 });

    // Sichtbar nur für Mitglieder, nie in der Sitemap
    const titles = (m: boolean) =>
      w.inTenant(async (tx) => (await listStorefrontProducts(tx, { member: m })).map((p) => p.id));
    expect(await titles(false)).not.toContain(coffee.productId);
    expect(await titles(true)).toContain(coffee.productId);
    const sitemap = await w.inTenant((tx) => listSitemap(tx));
    expect(sitemap.products.length).toBe(1);

    // Ohne Mitgliedschaft nicht in den Korb
    await expect(
      w.inTenant(async (tx) => {
        const cartId = await createCart(tx, w.tenant, w.shopId);
        await addToCart(tx, w.tenant, cartId, coffee.variant, 1);
      }),
    ).rejects.toThrow(new CartError("members_only"));

    // Als Mitglied: 15 % auf den Einzelkauf
    const cartId = await w.inTenant(async (tx) => {
      const id = await createCart(tx, w.tenant, w.shopId);
      await addToCart(tx, w.tenant, id, coffee.variant, 2, null, null, true);
      return id;
    });
    const [line] = (await w.inTenant((tx) => getCart(tx, cartId, w.shopId, member)))!.lines;
    expect(line).toMatchObject({ priceGross: 1700, listPrice: 2000, subscriptionProblem: null });
    const [withoutLogin] = (await w.inTenant((tx) => getCart(tx, cartId, w.shopId)))!.lines;
    expect(withoutLogin).toMatchObject({
      priceGross: 2000,
      subscriptionProblem: "Nur für Mitglieder",
    });

    // Andere Adresse als die Anmeldung: kein Mitglied, Bestellung abgelehnt
    await expect(order(w, cartId, "fremd@example.com", w.contract.email)).rejects.toThrow(
      OrderError,
    );
    const placed = await order(w, cartId, w.contract.email.toUpperCase(), w.contract.email);
    expect(placed.subtotal).toBe(3400);
  });

  it("Mitgliederrabatt nur auf Einzelkäufe, nicht ohne Anmeldung", async () => {
    const w = await club();
    const coffee = await clubCoffee(w);
    const cartId = await w.inTenant(async (tx) => {
      const id = await createCart(tx, w.tenant, w.shopId);
      await addToCart(tx, w.tenant, id, coffee.variant, 1);
      return id;
    });
    const anonymous = await order(w, cartId, w.contract.email, null);
    expect(anonymous.subtotal).toBe(2000);
    // Abo-Positionen behalten ihren Abo-Preis
    const member = await w.inTenant((tx) => membershipOf(tx, w.contract.email));
    const cart2 = await w.inTenant(async (tx) => {
      const id = await createCart(tx, w.tenant, w.shopId);
      await addToCart(tx, w.tenant, id, w.variant, 1, w.planId);
      return getCart(tx, id, w.shopId, member);
    });
    expect(cart2!.lines[0]).toMatchObject({ priceGross: 1490 });
  });

  it("Kategorie nur für Mitglieder sperrt ihre Artikel; nach dem Ende erlischt der Zugang", async () => {
    const w = await club();
    const category = await w.inTenant((tx) => createCategory(tx, w.tenant, "Club-Ecke"));
    await w.inTenant((tx) => setCategoryMembersOnly(tx, category.id, true));
    const coffee = await clubCoffee(w, { categoryId: category.id });
    const slugs = (m: boolean) =>
      w.inTenant(async (tx) => (await listStorefrontCategories(tx, m)).map((c) => c.slug));
    expect(await slugs(false)).not.toContain(category.slug);
    expect(await slugs(true)).toContain(category.slug);
    expect((await w.inTenant((tx) => listSitemap(tx))).categories).not.toContain(category.slug);

    // Gekündigt: bis zum Ende der bezahlten Zeit Mitglied, danach gesperrt
    await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika Mustermann",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    const paidUntil = w.contract.nextAt!;
    const before = await w.inTenant((tx) =>
      membershipOf(tx, w.contract.email, new Date(paidUntil.getTime() - DAY)),
    );
    const after = await w.inTenant((tx) =>
      membershipOf(tx, w.contract.email, new Date(paidUntil.getTime() + HOUR)),
    );
    expect(before).not.toBeNull();
    expect(after).toBeNull();
    const cartId = await w.inTenant(async (tx) => {
      const id = await createCart(tx, w.tenant, w.shopId);
      await addToCart(tx, w.tenant, id, coffee.variant, 1, null, null, Boolean(before));
      return id;
    });
    const [line] = (await w.inTenant((tx) => getCart(tx, cartId, w.shopId, after)))!.lines;
    expect(line!.subscriptionProblem).toBe("Nur für Mitglieder");
  });

  it("Kundenportal bietet Artikel nur für Mitglieder nur Mitgliedern als Einmal-Artikel an", async () => {
    const w = await world();
    const coffee = await clubCoffee(w as World, { membersOnly: true });
    const options = await w.inTenant((tx) => portalOptions(tx, w.contract));
    expect(options.oneTime.map((o) => o.variantId)).not.toContain(coffee.variant);
    await expect(
      w.inTenant((tx) =>
        addOneTimeItem(tx, w.tenant, w.contract.email, w.contract.number, coffee.variant, 1),
      ),
    ).rejects.toThrow(PortalError);
  });
});
