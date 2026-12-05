import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  createDiscountCode,
  deleteDiscountCode,
  DiscountError,
  listDiscountCodes,
  quoteDiscount,
  setCartDiscountCode,
  updateDiscountCode,
  type DiscountCodeInput,
} from "./queries/discounts.js";
import { createInvoice } from "./queries/invoices.js";
import {
  createSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
  setPlanAssignments,
} from "./queries/selling-plans.js";
import { contractsForOrder } from "./queries/subscription-contracts.js";
import { renewalQuote } from "./queries/subscription-renewals.js";
import {
  applyPaymentStatus,
  cancelOrder,
  getOrder,
  markOrderPaid,
  OrderError,
  placeOrder,
  restoreCart,
  shipOrder,
} from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { companyProfiles, discountRedemptions, shops, tenants, user } from "./schema/index.js";

/* Rabattcodes (Sprint P2) gegen wawisys_test, als App-Rolle. */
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
let shopId = "";
/** Tasche 23,80 € (19 %), Buch 10,70 € (7 %) */
let bag = "";
let book = "";
let bagProduct = "";
let planId = "";

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

const base: DiscountCodeInput = {
  code: "",
  kind: "percent",
  value: 10,
  minSubtotal: null,
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  firstOrderOnly: false,
  active: true,
  subscriptionScope: "first",
  subscriptionDeliveries: null,
};

const code = (input: Partial<DiscountCodeInput> & { code: string }) =>
  withTenant(app, tenant, (tx) => createDiscountCode(tx, tenant, { ...base, ...input }));

async function cart(
  items: [string, number][],
  discountCode: string | null,
  sellingPlanId: string | null = null,
) {
  return withTenant(app, tenant, async (tx) => {
    const id = await createCart(tx, tenant, shopId);
    for (const [variant, quantity] of items)
      await addToCart(tx, tenant, id, variant, quantity, sellingPlanId);
    await setCartDiscountCode(tx, id, discountCode);
    return id;
  });
}

const mail = (name: string) => `${name}-${run}@example.com`;

function order(
  cartId: string,
  email: string,
  extra: Partial<Parameters<typeof placeOrder>[1]> = {},
) {
  return withTenant(app, tenant, (tx) =>
    placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      ...extra,
    }),
  );
}

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "rab", email: `rab-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Rabatt GmbH",
    slug: `rab-${run}`,
  });
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const product = async (title: string, sku: string, priceGross: number, taxRate: number) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku: `${sku}-${run}`, ean: null, priceGross, taxRate }],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 100, reason: "receipt" });
      if (sku === "T") bagProduct = id;
      return variant;
    };
    bag = await product("Tasche", "T", 2380, 19);
    book = await product("Buch", "B", 1070, 7);
    await tx.update(companyProfiles).set({
      street: "Werkstr. 5",
      postalCode: "20095",
      city: "Hamburg",
      taxNumber: "22/123/45678",
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Rabattcodes", () => {
  it("verteilt Prozent auf die Positionen, Steuer je Satz anteilig, Rechnung zeigt den Rabatt", async () => {
    await code({ code: "WILLKOMMEN10" });
    // Groß/klein und Leerzeichen egal
    const placed = await order(
      await cart(
        [
          [bag, 1],
          [book, 1],
        ],
        " willkommen10",
      ),
      mail("erika"),
    );
    // 34,50 € Waren, 10 % = 3,45 €, Versand 4,90 € (unter 50 €)
    expect([placed.subtotal, placed.discount, placed.shippingCost, placed.total]).toEqual([
      3450, 345, 490, 3595,
    ]);
    expect(placed.discountCode).toBe("WILLKOMMEN10");
    // Waren nach Rabatt 21,42 € (19 %) und 9,63 € (7 %), Versand anteilig 3,38 € / 1,52 €
    expect(placed.taxes).toEqual({ "19": 396, "7": 73 });
    const full = await withTenant(app, tenant, (tx) => getOrder(tx, placed.id));
    expect(
      full!.items.map((i) => [i.lineTotal, i.discount, i.taxAmount]).sort((x, y) => y[0]! - x[0]!),
    ).toEqual([
      [2380, 238, 342],
      [1070, 107, 63],
    ]);

    await withTenant(app, tenant, async (tx) => {
      await markOrderPaid(tx, tenant, placed.id);
      await shipOrder(tx, tenant, placed.id, { carrier: null, trackingNumber: null });
    });
    const invoice = await withTenant(app, tenant, (tx) => createInvoice(tx, tenant, placed.id));
    expect(invoice.data.discount).toEqual({ code: "WILLKOMMEN10", gross: 345 });
    expect(invoice.data.total).toEqual({ gross: 3595, tax: 469, net: 3126 });
    expect(invoice.data.taxGroups.map((g) => [g.rate, g.gross, g.tax])).toEqual([
      [19, 2480, 396],
      [7, 1115, 73],
    ]);

    const [listed] = (await withTenant(app, tenant, (tx) => listDiscountCodes(tx))).filter(
      (c) => c.code === "WILLKOMMEN10",
    );
    expect([listed!.redemptions, listed!.saved]).toEqual([1, 345]);
  });

  it("je Kunde einmal – Storno gibt die Einlösung wieder frei", async () => {
    await code({ code: "EINMAL", perCustomerLimit: 1 });
    const first = await order(await cart([[bag, 1]], "EINMAL"), mail("anna"));
    const again = order(await cart([[bag, 1]], "EINMAL"), mail("Anna"));
    await expect(again).rejects.toThrow(
      "Rabattcode „EINMAL“: Du hast diesen Code schon eingelöst.",
    );
    await expect(again).rejects.toBeInstanceOf(OrderError);
    // Andere Adresse darf
    await order(await cart([[bag, 1]], "EINMAL"), mail("bernd"));
    await withTenant(app, tenant, (tx) => cancelOrder(tx, tenant, first.id));
    const retry = await order(await cart([[bag, 1]], "EINMAL"), mail("anna"));
    expect(retry.discount).toBe(238);
  });

  it("die Grenze insgesamt hält auch bei gleichzeitigen Bestellungen", async () => {
    await code({ code: "NUREINER", usageLimit: 1 });
    const carts = await Promise.all(["c1", "c2", "c3"].map(() => cart([[bag, 1]], "NUREINER")));
    const results = await Promise.allSettled(carts.map((id, i) => order(id, mail(`schnell${i}`))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed).toHaveLength(2);
    for (const r of failed)
      expect(String(r.reason)).toContain("Dieser Code ist schon vollständig eingelöst.");
    // Die Körbe der abgelehnten Bestellungen bleiben, wie sie waren
    const left = await withTenant(app, tenant, (tx) =>
      Promise.all(carts.map((id) => getCart(tx, id, shopId))),
    );
    expect(left.filter(Boolean)).toHaveLength(2);
  });

  it("Gratisversand, Betrag höchstens bis 0, nur erste Bestellung", async () => {
    await code({ code: "GRATIS", kind: "free_shipping", value: 0 });
    const free = await order(await cart([[book, 1]], "GRATIS"), mail("gratis"));
    expect([free.subtotal, free.discount, free.shippingCost, free.total]).toEqual([
      1070, 0, 0, 1070,
    ]);
    expect(free.discountCode).toBe("GRATIS");
    expect(free.taxes).toEqual({ "7": 70 });
    const [redemption] = await withTenant(app, tenant, (tx) =>
      tx.select().from(discountRedemptions).where(eq(discountRedemptions.orderId, free.id)),
    );
    expect(redemption!.amount).toBe(490);

    await code({ code: "FUENFZIG", kind: "amount", value: 5000 });
    const capped = await order(await cart([[book, 1]], "FUENFZIG"), mail("fuenfzig"));
    // Waren auf 0, der Versand bleibt
    expect([capped.discount, capped.shippingCost, capped.total]).toEqual([1070, 490, 490]);
    expect(capped.taxes).toEqual({ "7": 32 });

    await code({ code: "NEUKUNDE", firstOrderOnly: true });
    await expect(order(await cart([[book, 1]], "NEUKUNDE"), mail("gratis"))).rejects.toThrow(
      "Dieser Code gilt nur für die erste Bestellung.",
    );
    expect((await order(await cart([[book, 1]], "NEUKUNDE"), mail("neu"))).discount).toBe(107);
  });

  it("ungültige Codes: Korb zeigt den Grund, die Bestellung lehnt ab", async () => {
    await code({ code: "AB30", minSubtotal: 3000 });
    await code({ code: "PAUSE", active: false });
    await code({
      code: "VORBEI",
      startsAt: new Date("2026-01-01T00:00:00Z"),
      endsAt: new Date("2026-02-01T00:00:00Z"),
    });
    const quote = (input: string) =>
      withTenant(app, tenant, (tx) => quoteDiscount(tx, input, [2550]));
    expect((await quote("ab30")).problem).toMatch(/es fehlen noch 4,50\s€\.$/);
    expect((await quote("PAUSE")).problem).toBe("Dieser Code ist nicht gültig.");
    expect((await quote("VORBEI")).problem).toBe("Dieser Code ist abgelaufen.");
    expect((await quote("GIBTSNICHT")).problem).toBe("Diesen Code kennen wir nicht.");
    await expect(order(await cart([[book, 1]], "AB30"), mail("klein"))).rejects.toThrow(
      /^Rabattcode „AB30“: Dieser Code gilt ab 30,00/,
    );
  });

  it("abgebrochene Zahlung: Einlösung frei, Code wieder im Korb", async () => {
    await code({ code: "ONLINE", usageLimit: 1 });
    const placed = await order(await cart([[bag, 1]], "ONLINE"), mail("online"), {
      paymentProvider: "mollie",
      awaitPayment: true,
    });
    await withTenant(app, tenant, (tx) => applyPaymentStatus(tx, tenant, placed.id, "canceled"));
    const restored = await withTenant(app, tenant, async (tx) => {
      const id = await restoreCart(tx, tenant, shopId, placed.id);
      return getCart(tx, id, shopId);
    });
    expect(restored!.discountCode).toBe("ONLINE");
    // Die Grenze von 1 ist wieder frei
    expect((await order(restored!.id, mail("online"))).discount).toBe(238);
  });

  it("Admin: Code nur einmal, nach Einlösung fest, löschen nur ohne Einlösung", async () => {
    await expect(code({ code: "willkommen10" })).rejects.toThrow("Diesen Code gibt es schon.");
    await expect(code({ code: "x" })).rejects.toBeInstanceOf(DiscountError);
    const codes = await withTenant(app, tenant, (tx) => listDiscountCodes(tx));
    const used = codes.find((c) => c.code === "WILLKOMMEN10")!;
    await expect(
      withTenant(app, tenant, (tx) =>
        updateDiscountCode(tx, used.id, { ...base, code: used.code, value: 20 }),
      ),
    ).rejects.toThrow(/schon eingelöst/);
    // Bedingungen dürfen sich ändern
    const changed = await withTenant(app, tenant, (tx) =>
      updateDiscountCode(tx, used.id, { ...base, code: used.code, usageLimit: 100 }),
    );
    expect(changed.usageLimit).toBe(100);
    await expect(withTenant(app, tenant, (tx) => deleteDiscountCode(tx, used.id))).rejects.toThrow(
      /nur pausieren/,
    );
    const unused = codes.find((c) => c.code === "PAUSE")!;
    await withTenant(app, tenant, (tx) => deleteDiscountCode(tx, unused.id));
    expect(
      (await withTenant(app, tenant, (tx) => listDiscountCodes(tx))).some(
        (c) => c.code === "PAUSE",
      ),
    ).toBe(false);
  });

  it("Abo: Prozent-Code für die ersten Lieferungen bzw. jede, sonst nur die erste Bestellung", async () => {
    await withTenant(app, tenant, async (tx) => {
      await saveSubscriptionSettings(tx, tenant, {
        ...DEFAULT_SUBSCRIPTION_SETTINGS,
        enabled: true,
        invoiceMode: true,
      });
      planId = await createSellingPlan(tx, tenant, {
        name: "Monatlich",
        active: true,
        intervalUnit: "month",
        intervalCount: 1,
        discount: { type: "percent", value: 10 },
        discountSteps: [],
        minDeliveries: null,
        maxDeliveries: null,
        setupFee: 0,
        minOrderValue: null,
        shipping: "normal",
      });
      await setPlanAssignments(tx, tenant, planId, {
        productIds: [bagProduct],
        variantIds: [],
        categoryIds: [],
      });
    });
    await code({
      code: "ABO20",
      value: 20,
      subscriptionScope: "limited",
      subscriptionDeliveries: 2,
    });
    await code({ code: "IMMER5", value: 5, subscriptionScope: "forever" });
    await code({ code: "NURERST", value: 50 });
    // Betrag gilt nie für Folgelieferungen – auch wenn man es versucht
    const amount = await code({
      code: "ABOEURO",
      kind: "amount",
      value: 500,
      subscriptionScope: "forever",
    });
    expect([amount.subscriptionScope, amount.subscriptionDeliveries]).toEqual(["first", null]);

    const subscribe = async (discountCode: string, who: string) => {
      const placed = await order(await cart([[bag, 1]], discountCode, planId), mail(who), {
        allowSubscriptions: true,
      });
      await withTenant(app, tenant, (tx) => markOrderPaid(tx, tenant, placed.id));
      const [contract] = await withTenant(app, tenant, (tx) => contractsForOrder(tx, placed.id));
      const price = (delivery: number) =>
        withTenant(app, tenant, async (tx) => {
          const quote = await renewalQuote(tx, contract!, delivery);
          return [quote.lines[0]!.unitPrice, quote.priceChanged] as const;
        });
      return { placed, contract: contract!, price };
    };

    // Abo-Preis 21,42 € (10 %), Code 20 % für Lieferung 1 und 2
    const limited = await subscribe("ABO20", "abo20");
    expect(limited.placed.discount).toBe(428);
    expect(limited.contract.couponDiscount).toEqual({ code: "ABO20", percent: 20, toDelivery: 2 });
    expect(await limited.price(2)).toEqual([1714, false]);
    // Ab Lieferung 3 der normale Abo-Preis – das ist eine Preisänderung (Hinweis in der Erinnerung)
    expect(await limited.price(3)).toEqual([2142, true]);

    const forever = await subscribe("IMMER5", "immer5");
    expect(forever.contract.couponDiscount).toEqual({
      code: "IMMER5",
      percent: 5,
      toDelivery: null,
    });
    expect(await forever.price(12)).toEqual([2035, false]);

    const first = await subscribe("NURERST", "nurerst");
    expect(first.placed.discount).toBe(1071);
    expect(first.contract.couponDiscount).toBeNull();
    expect(await first.price(2)).toEqual([2142, false]);
  });
});
