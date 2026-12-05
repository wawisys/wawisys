import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  applyPaymentStatus,
  cancelOrder,
  markOrderPaid,
  orderStats,
  salesReport,
  getOrderByNumber,
  shipOrder,
  trackingUrl,
  getOrder,
  getOrderByPaymentRef,
  getOrderByToken,
  listOrders,
  OrderError,
  placeOrder,
  restoreCart,
  setOrderPayment,
} from "./queries/orders.js";
import { bookStock, stockForVariants, warehouseStockFor } from "./queries/stock.js";
import { listWarehouses, saveWarehouse } from "./queries/warehouses.js";
import { createTenant } from "./queries/tenants.js";
import { customers, jobs, shops, stockMovements, tenants, user } from "./schema/index.js";

/* Bestellungen gegen wawisys_test, als App-Rolle. */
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
let variant = "";

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

async function cartWith(quantity: number) {
  const cartId = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopId));
  await withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variant, quantity));
  return cartId;
}

function order(cartId: string, extra: Partial<Parameters<typeof placeOrder>[1]> = {}) {
  return withTenant(app, tenant, (tx) =>
    placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: `Erika-${run}@Example.com`,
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
  tenant = await makeTenant("order-a");
  other = await makeTenant("order-b");
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const productId = await saveProduct(tx, tenant, {
      title: "Tasche",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `T-${run}`, ean: null, priceGross: 2380, taxRate: 19 }],
    });
    variant = (await getProduct(tx, productId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 5, reason: "receipt" });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Bestellung", () => {
  it("legt Bestellung an, bucht Bestand, legt Kunden an und leert den Korb", async () => {
    const cartId = await cartWith(2);
    const placed = await order(cartId);
    expect(placed.number).toBe(1001);
    // 2 × 23,80 € + 4,90 € Versand (unter 50 €)
    expect([placed.subtotal, placed.shippingCost, placed.total]).toEqual([4760, 490, 5250]);
    expect(placed.taxes).toEqual({ "19": 838 });
    expect(placed.email).toBe(`erika-${run}@example.com`);

    await withTenant(app, tenant, async (tx) => {
      expect((await stockForVariants(tx, [variant])).get(variant)).toBe(3);
      const moves = await tx
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.orderId, placed.id));
      expect(moves.map((m) => [m.reason, m.quantity])).toEqual([["sale", -2]]);
      const [customer] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, placed.customerId!));
      expect([customer?.firstName, customer?.lastName]).toEqual(["Erika", "Mustermann"]);
      expect(await getCart(tx, cartId, shopId)).toBeNull();
      const mails = await tx.select().from(jobs).where(eq(jobs.type, "mail"));
      expect(mails.map((j) => (j.payload as { template: string }).template).sort()).toEqual([
        "order_confirmation",
        "order_notification",
      ]);
    });

    const viaToken = await withTenant(app, tenant, (tx) =>
      getOrderByToken(tx, shopId, placed.statusToken),
    );
    expect(viaToken?.items.map((i) => [i.sku, i.quantity, i.lineTotal, i.taxAmount])).toEqual([
      [`T-${run}`, 2, 4760, 760],
    ]);
    expect(
      await withTenant(app, tenant, (tx) => getOrderByToken(tx, randomUUID(), placed.statusToken)),
    ).toBeNull();
  });

  it("zählt weiter und verknüpft den bestehenden Kunden", async () => {
    const first = (await withTenant(app, tenant, (tx) => listOrders(tx)))[0]!;
    const second = await order(await cartWith(1), { smallBusiness: true });
    expect(second.number).toBe(1002);
    expect(second.customerId).toBe(first.customerId);
    expect(second.taxes).toEqual({});
  });

  it("bricht ab, wenn der Bestand inzwischen nicht reicht – und hinterlässt nichts", async () => {
    const cartId = await cartWith(2);
    // Jemand anderes kauft den Rest weg
    await withTenant(app, tenant, (tx) =>
      bookStock(tx, tenant, { variantId: variant, quantity: -1, reason: "shrinkage" }),
    );
    await expect(order(cartId)).rejects.toBeInstanceOf(OrderError);
    const all = await withTenant(app, tenant, (tx) => listOrders(tx));
    expect(all).toHaveLength(2);
    expect(
      (await withTenant(app, tenant, (tx) => getCart(tx, cartId, shopId)))?.lines,
    ).toHaveLength(1);
  });

  it("fremde Tenants sehen keine Bestellungen", async () => {
    expect(await withTenant(app, other, (tx) => listOrders(tx))).toEqual([]);
  });

  it("Online-Zahlung: Mails erst bei „paid“, doppelte Meldungen ändern nichts", async () => {
    const placed = await order(await cartWith(1), {
      paymentProvider: "mollie",
      awaitPayment: true,
    });
    const mails = () =>
      withTenant(app, tenant, async (tx) =>
        (await tx.select().from(jobs).where(eq(jobs.type, "mail"))).filter(
          (j) => (j.payload as { orderId: string }).orderId === placed.id,
        ),
      );
    expect(await mails()).toHaveLength(0);
    await withTenant(app, tenant, (tx) =>
      setOrderPayment(tx, placed.id, { ref: `tr_${run}`, status: "open" }),
    );
    expect((await withTenant(app, tenant, (tx) => getOrderByPaymentRef(tx, `tr_${run}`)))?.id).toBe(
      placed.id,
    );
    expect(
      await withTenant(app, tenant, (tx) => applyPaymentStatus(tx, tenant, placed.id, "paid")),
    ).toBe("paid");
    expect(
      await withTenant(app, tenant, (tx) => applyPaymentStatus(tx, tenant, placed.id, "paid")),
    ).toBeNull();
    expect(await mails()).toHaveLength(2);
    const paid = await withTenant(app, tenant, (tx) => getOrder(tx, placed.id));
    expect([paid?.status, paid?.paymentStatus, paid?.paidAt !== null]).toEqual([
      "paid",
      "paid",
      true,
    ]);
  });

  it("abgebrochene Zahlung storniert, gibt Bestand frei und füllt einen neuen Korb", async () => {
    await withTenant(app, tenant, (tx) =>
      bookStock(tx, tenant, { variantId: variant, quantity: 3, reason: "receipt" }),
    );
    const before = (await withTenant(app, tenant, (tx) => stockForVariants(tx, [variant]))).get(
      variant,
    )!;
    const placed = await order(await cartWith(1), {
      paymentProvider: "mollie",
      awaitPayment: true,
    });
    expect(
      await withTenant(app, tenant, (tx) => applyPaymentStatus(tx, tenant, placed.id, "canceled")),
    ).toBe("cancelled");
    // Webhook kommt danach noch einmal: keine zweite Rückbuchung
    await withTenant(app, tenant, (tx) => applyPaymentStatus(tx, tenant, placed.id, "canceled"));
    await withTenant(app, tenant, async (tx) => {
      expect((await stockForVariants(tx, [variant])).get(variant)).toBe(before);
      const o = await getOrder(tx, placed.id);
      expect([o?.status, o?.cancelledAt !== null]).toEqual(["cancelled", true]);
      const cartId = await restoreCart(tx, tenant, shopId, placed.id);
      expect((await getCart(tx, cartId, shopId))?.lines.map((l) => l.quantity)).toEqual([1]);
    });
  });

  it("Vorkasse: bezahlt von Hand, versendet mit Mail, Sendungsnummer nachträglich korrigierbar", async () => {
    await withTenant(app, tenant, (tx) =>
      bookStock(tx, tenant, { variantId: variant, quantity: 2, reason: "receipt" }),
    );
    const placed = await order(await cartWith(1));
    const ship = (n: string) =>
      withTenant(app, tenant, (tx) =>
        shipOrder(tx, tenant, placed.id, { carrier: "dhl", trackingNumber: n }),
      );
    // Unbezahlt wird nicht versendet
    expect(await ship("111")).toBeNull();
    expect(await withTenant(app, tenant, (tx) => markOrderPaid(tx, tenant, placed.id))).toBe(true);
    expect(await withTenant(app, tenant, (tx) => markOrderPaid(tx, tenant, placed.id))).toBe(false);
    expect(await ship("222")).toBe("shipped");
    expect(await ship("333")).toBe("updated");
    await withTenant(app, tenant, async (tx) => {
      const o = (await getOrder(tx, placed.id))!;
      expect([o.status, o.trackingNumber, o.shippedAt !== null]).toEqual(["shipped", "333", true]);
      const invoiceJobs = (await tx.select().from(jobs).where(eq(jobs.type, "invoice"))).filter(
        (j) => (j.payload as { orderId: string }).orderId === placed.id,
      );
      expect(invoiceJobs).toHaveLength(1);
      // Versendetes lässt sich nicht mehr stornieren
      expect(await cancelOrder(tx, tenant, placed.id)).toBe(false);
    });
    expect(trackingUrl("dhl", "333")).toContain("piececode=333");
    expect(trackingUrl("other", "333")).toBeNull();
  });

  it("Storno bucht in die Lager zurück, aus denen verkauft wurde", async () => {
    const { main, second } = await withTenant(app, tenant, async (tx) => {
      const main = (await listWarehouses(tx, tenant))[0]!.id;
      const second = await saveWarehouse(tx, tenant, {
        name: "Zweitlager",
        street: "",
        postalCode: "",
        city: "",
        country: "DE",
        sellable: true,
      });
      await bookStock(tx, tenant, {
        variantId: variant,
        quantity: 2,
        reason: "receipt",
        warehouseId: second,
      });
      return { main, second };
    });
    const stock = async () =>
      (await withTenant(app, tenant, (tx) => warehouseStockFor(tx, [variant]))).get(variant)!;
    const before = await stock();
    const fromMain = before.get(main)!;
    // Mehr als im Standard-Lager liegt: der Rest kommt aus dem Zweitlager
    const placed = await order(await cartWith(fromMain + 1));
    expect([(await stock()).get(main), (await stock()).get(second)]).toEqual([0, 1]);
    await withTenant(app, tenant, (tx) => cancelOrder(tx, tenant, placed.id));
    expect(await stock()).toEqual(before);
  });

  it("Storno merkt sich die Erstattung und schreibt dem Kunden", async () => {
    const placed = await order(await cartWith(1));
    await withTenant(app, tenant, async (tx) => {
      expect(
        await cancelOrder(tx, tenant, placed.id, { refundRef: "re_test", notifyCustomer: true }),
      ).toBe(true);
      const o = (await getOrder(tx, placed.id))!;
      expect([o.status, o.refundRef, o.refundedAt !== null]).toEqual([
        "cancelled",
        "re_test",
        true,
      ]);
      const mails = (await tx.select().from(jobs).where(eq(jobs.type, "mail"))).filter(
        (j) => (j.payload as { orderId: string }).orderId === placed.id,
      );
      expect(mails.map((j) => (j.payload as { template: string }).template).sort()).toEqual([
        "order_cancelled",
        "order_confirmation",
        "order_notification",
      ]);
    });
  });

  it("Kennzahlen: Umsatz nur aus Bezahltem, Testbestellungen nur auf Wunsch", async () => {
    const placed = await order(await cartWith(1), { test: true });
    await withTenant(app, tenant, (tx) => markOrderPaid(tx, tenant, placed.id));
    const withTest = await withTenant(app, tenant, (tx) => orderStats(tx, { includeTest: true }));
    const without = await withTenant(app, tenant, (tx) => orderStats(tx, { includeTest: false }));
    expect(withTest.revenueToday - without.revenueToday).toBe(placed.total);
    expect(withTest.revenue30Days).toBeGreaterThanOrEqual(withTest.revenueToday);
    expect(withTest.toShip - without.toShip).toBe(1);
    // 1002 (Mollie, bezahlt) und die Vorkasse aus dem vorigen Test (versendet) zählen, Storniertes nicht
    const all = await withTenant(app, tenant, (tx) => listOrders(tx));
    const expected = all
      .filter((o) => !o.test && (o.status === "paid" || o.status === "shipped"))
      .reduce((sum, o) => sum + o.total, 0);
    expect(without.revenueToday).toBe(expected);
    expect(without.open).toBe(all.filter((o) => !o.test && o.status === "new").length);
  });

  it("Umsatzbericht: Zeitraum, Vorzeitraum, meistverkaufte Artikel", async () => {
    const report = await withTenant(app, tenant, (tx) =>
      salesReport(tx, 30, { includeTest: true }),
    );
    const stats = await withTenant(app, tenant, (tx) => orderStats(tx, { includeTest: true }));
    expect(report.revenue).toBe(stats.revenue30Days);
    expect(report.previous).toEqual({ revenue: 0, orders: 0 });
    expect(report.topProducts[0]).toMatchObject({ title: "Tasche" });
    expect(report.averageOrder).toBe(Math.round(report.revenue / report.orders));
    const first = await withTenant(app, tenant, (tx) => getOrderByNumber(tx, 1001));
    expect(first?.number).toBe(1001);
  });
});
