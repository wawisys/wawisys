import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  getReminderSettings,
  PAYMENT_CANCELLED_MAIL,
  PAYMENT_REMINDER_MAIL,
  paymentReminderTenants,
  planPaymentReminders,
  ReminderError,
  saveReminderSettings,
  sendPaymentReminder,
} from "./queries/dunning.js";
import { markOrderPaid, placeOrder } from "./queries/orders.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { DEFAULT_REMINDER_SETTINGS } from "./dunning-rules.js";
import { jobs, orders, shops, tenants, user } from "./schema/index.js";

/* Zahlungserinnerungen bei Vorkasse (Phase O, Sprint O1). */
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
const DAY = 24 * 60 * 60 * 1000;
const on = { ...DEFAULT_REMINDER_SETTINGS, enabled: true };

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

async function setup() {
  const userId = randomUUID();
  const label = `mahn-${created.length}`;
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
    const id = await saveProduct(tx, tenant, {
      title: "Grillzange",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `Z-${label}-${run}`, ean: null, priceGross: 1000, taxRate: 19 },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
    return { tenant, inTenant, shopId: shop!.id, variant };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Vorkasse-Bestellung über 2 Zangen, `daysAgo` Tage alt */
async function order(s: Setup, daysAgo: number, now: Date) {
  const placed = await s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.variant, 2);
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
  await owner
    .update(orders)
    .set({ createdAt: new Date(now.getTime() - daysAgo * DAY) })
    .where(eq(orders.id, placed.id));
  return placed;
}

const state = (id: string) =>
  owner
    .select({
      status: orders.status,
      sent: orders.paymentReminders,
      remindedAt: orders.paymentRemindedAt,
    })
    .from(orders)
    .where(eq(orders.id, id))
    .then((r) => r[0]!);

const mails = (id: string) =>
  owner
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(
      sql`${jobs.payload}->>'orderId' = ${id} and ${jobs.payload}->>'template' like 'payment_%'`,
    )
    .orderBy(jobs.createdAt)
    .then((r) => r.map((j) => j.payload));

const stock = (s: Setup) =>
  s.inTenant((tx) => stockForVariants(tx, [s.variant])).then((m) => m.get(s.variant));

describe("Zahlungserinnerungen", () => {
  it("Tag 7 erste, Tag 14 letzte Erinnerung, Tag 21 Storno mit Bestand zurück", async () => {
    const s = await setup();
    const now = new Date();
    const o = await order(s, 7, now);
    expect(await stock(s)).toBe(8);

    // Ausgeschaltet (Standard): nichts passiert, die Firma ist für den Worker nicht dabei
    expect(await s.inTenant((tx) => getReminderSettings(tx))).toEqual(DEFAULT_REMINDER_SETTINGS);
    expect(await paymentReminderTenants(app, now)).not.toContain(s.tenant);
    expect(await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, now))).toEqual({
      reminded: 0,
      cancelled: 0,
    });

    await s.inTenant((tx) => saveReminderSettings(tx, s.tenant, on));
    expect(await paymentReminderTenants(app, now)).toContain(s.tenant);
    expect(await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, now))).toEqual({
      reminded: 1,
      cancelled: 0,
    });
    expect(await state(o.id)).toMatchObject({ status: "new", sent: 1 });
    // Eine Stunde später: nichts doppelt
    const later = new Date(now.getTime() + 3600_000);
    expect((await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, later))).reminded).toBe(0);

    const day14 = new Date(now.getTime() + 7 * DAY);
    expect((await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, day14))).reminded).toBe(1);
    expect(await state(o.id)).toMatchObject({ status: "new", sent: 2 });

    const day21 = new Date(now.getTime() + 14 * DAY);
    expect(await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, day21))).toEqual({
      reminded: 0,
      cancelled: 1,
    });
    expect((await state(o.id)).status).toBe("cancelled");
    expect(await stock(s)).toBe(10);
    expect(await mails(o.id)).toEqual([
      { template: PAYMENT_REMINDER_MAIL, orderId: o.id, last: false },
      { template: PAYMENT_REMINDER_MAIL, orderId: o.id, last: true },
      { template: PAYMENT_CANCELLED_MAIL, orderId: o.id },
    ]);
  });

  it("nur offene Vorkasse-Bestellungen; bezahlte und andere Zahlarten bleiben unberührt", async () => {
    const s = await setup();
    const now = new Date();
    await s.inTenant((tx) => saveReminderSettings(tx, s.tenant, on));
    const fresh = await order(s, 3, now);
    const paid = await order(s, 10, now);
    const online = await order(s, 10, now);
    await s.inTenant((tx) => markOrderPaid(tx, s.tenant, paid.id));
    await owner.update(orders).set({ paymentProvider: "mollie" }).where(eq(orders.id, online.id));
    expect(await paymentReminderTenants(app, now)).not.toContain(s.tenant);
    expect((await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, now))).reminded).toBe(0);
    for (const o of [fresh, paid, online]) expect((await state(o.id)).sent).toBe(0);
  });

  it("von Hand: auch ausgeschaltet; nach allen Stufen verschiebt sie das Storno", async () => {
    const s = await setup();
    const now = new Date();
    // 20 Tage alt: ohne Erinnerung von Hand wäre morgen Storno-Tag
    const o = await order(s, 20, now);
    expect(await s.inTenant((tx) => sendPaymentReminder(tx, s.tenant, o.id, now))).toEqual({
      last: false,
    });
    expect(await state(o.id)).toMatchObject({ sent: 1 });

    await s.inTenant((tx) => saveReminderSettings(tx, s.tenant, on));
    expect(await s.inTenant((tx) => sendPaymentReminder(tx, s.tenant, o.id, now))).toEqual({
      last: true,
    });
    // Noch einmal: bleibt bei 2, die 7 Tage bis zum Storno zählen ab jetzt
    const later = new Date(now.getTime() + DAY);
    await s.inTenant((tx) => sendPaymentReminder(tx, s.tenant, o.id, later));
    expect(await state(o.id)).toMatchObject({ sent: 2, remindedAt: later });
    const day2 = new Date(now.getTime() + 2 * DAY);
    expect((await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, day2))).cancelled).toBe(0);
    const day8 = new Date(now.getTime() + 8 * DAY);
    expect((await s.inTenant((tx) => planPaymentReminders(tx, s.tenant, day8))).cancelled).toBe(1);

    await expect(
      s.inTenant((tx) => sendPaymentReminder(tx, s.tenant, o.id, now)),
    ).rejects.toBeInstanceOf(ReminderError);
  });

  it("Einstellungen werden geprüft; RLS trennt die Firmen", async () => {
    const s = await setup();
    const other = await setup();
    await expect(
      s.inTenant((tx) => saveReminderSettings(tx, s.tenant, { ...on, secondDays: 5 })),
    ).rejects.toThrow("Die letzte Erinnerung muss nach der ersten kommen.");
    await s.inTenant((tx) =>
      saveReminderSettings(tx, s.tenant, { ...on, secondDays: null, cancelDays: null }),
    );
    expect(await s.inTenant((tx) => getReminderSettings(tx))).toMatchObject({
      enabled: true,
      secondDays: null,
    });
    expect(await other.inTenant((tx) => getReminderSettings(tx))).toEqual(
      DEFAULT_REMINDER_SETTINGS,
    );
    const o = await order(s, 1, new Date());
    await expect(
      other.inTenant((tx) => sendPaymentReminder(tx, other.tenant, o.id)),
    ).rejects.toBeInstanceOf(ReminderError);
  });
});
