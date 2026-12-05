import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { applyPaymentStatus, placeOrder, setOrderPayment } from "./queries/orders.js";
import { MANDATE_REFUND_JOB, pauseSubscription } from "./queries/subscription-portal.js";
import { renewalQuote } from "./queries/subscription-renewals.js";
import { jobs, shops, subscriptionContracts, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { berlinDay } from "./subscription-rules.js";

/* Probezeit und feste Termine (Sprint S7 Schritt 1). */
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

const dayOfMonth = (date: Date) => berlinDay(date).slice(8);

describe("Feste Termine", () => {
  it("Magazin-Abo bucht immer am 1. – auch nach einer Pause", async () => {
    const w = await world({
      plan: {
        intervalUnit: "month",
        intervalCount: 1,
        fixed: { days: [1], cutoffDays: 5 },
      },
    });
    const contract = await w.reload();
    expect(dayOfMonth(contract.scheduleAnchor!)).toBe("01");
    expect(dayOfMonth(contract.nextAt!)).toBe("01");

    // Zwei Verlängerungen: Bestellung am Termin, Abbuchung bezahlt, nächster Termin wieder am 1.
    const charged: string[] = [];
    for (let i = 0; i < 2; i++) {
      const c = await w.reload();
      charged.push(berlinDay(c.nextAt!));
      await w.plan(new Date(c.nextAt!.getTime() + HOUR));
      const [order] = (await w.renewals()).slice(-1);
      await w.inTenant((tx) =>
        applyPaymentStatus(tx, w.tenant, order!.id, "paid", { customerId: null, mandateId: null }),
      );
    }
    expect(charged.map((d) => d.slice(8))).toEqual(["01", "01"]);
    const after = await w.reload();
    expect(after.deliveries).toBe(3);
    expect(dayOfMonth(after.nextAt!)).toBe("01");

    // Pause bis zum 10. eines Monats → weiter am 1. danach
    const until = new Date(after.nextAt!.getTime() + 9 * DAY);
    await w.inTenant((tx) =>
      pauseSubscription(tx, w.tenant, after.email, after.number, until, new Date(), {
        by: "merchant",
        userId: "x",
      }),
    );
    const paused = await w.reload();
    expect(dayOfMonth(paused.nextAt!)).toBe("01");
    expect(paused.nextAt!.getTime()).toBeGreaterThan(until.getTime());
  });
});

describe("Probezeit", () => {
  it("erste Lieferung gratis, zweite nach 14 Tagen zum Abo-Preis; Hinweis vorher, auch ohne Erinnerungen", async () => {
    const start = Date.now();
    const w = await world({
      plan: { trial: { days: 14, percent: 100 } },
      settings: { reminderDays: 0 },
    });
    expect(w.first.subtotal).toBe(0);
    const contract = await w.reload();
    expect(Math.round((contract.nextAt!.getTime() - start) / DAY)).toBe(14);
    const quote = await w.inTenant((tx) => renewalQuote(tx, contract));
    expect(quote.lines[0]!.unitPrice).toBe(1341);
    expect(quote.priceChanged).toBe(true);

    // 3 Tage vorher: Hinweis zum Ende der Probezeit
    await w.plan(new Date(contract.nextAt!.getTime() - 3 * DAY + HOUR));
    expect(await w.mails()).toContain("subscription_reminder");
  });

  it("0-€-Bestellung über Mollie: 0,01 € fürs Mandat werden nach der Zahlung erstattet", async () => {
    const w = await world({
      plan: { trial: { days: 14, percent: 100 }, shipping: "free" },
    });
    const order = await w.inTenant(async (tx) => {
      const [shop] = await tx.select().from(shops);
      const cartId = await createCart(tx, w.tenant, shop!.id);
      await addToCart(tx, w.tenant, cartId, w.variant, 1, w.contract.sellingPlanId);
      const placed = await placeOrder(tx, {
        tenantId: w.tenant,
        shopId: shop!.id,
        cartId,
        email: `probe-${run}@example.com`,
        phone: null,
        billingAddress: w.contract.billingAddress,
        shippingAddress: w.contract.shippingAddress,
        paymentProvider: "mollie",
        note: "",
        test: false,
        smallBusiness: false,
        awaitPayment: true,
        allowSubscriptions: true,
      });
      await setOrderPayment(tx, placed.id, { ref: "tr_probe1", status: "open" });
      return placed;
    });
    expect(order.total).toBe(0);
    await w.inTenant((tx) =>
      applyPaymentStatus(tx, w.tenant, order.id, "paid", {
        customerId: "cst_p",
        mandateId: "mdt_p",
      }),
    );
    const refunds = await w.inTenant((tx) =>
      tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, MANDATE_REFUND_JOB)),
    );
    expect(refunds).toEqual([
      {
        payload: expect.objectContaining({ paymentRef: "tr_probe1", contractNumber: order.number }),
      },
    ]);
    const [contract] = await w.inTenant((tx) =>
      tx
        .select()
        .from(subscriptionContracts)
        .where(eq(subscriptionContracts.email, `probe-${run}@example.com`)),
    );
    expect(contract).toMatchObject({ paymentMode: "charge", mollieMandateId: "mdt_p" });
  });
});
