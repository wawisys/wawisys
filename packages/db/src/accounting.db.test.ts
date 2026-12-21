import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  getAccountingSettings,
  invoicesInPeriod,
  saveAccountingSettings,
} from "./queries/accounting.js";
import { createInvoice } from "./queries/invoices.js";
import { defaultAccountingSettings } from "./datev.js";
import { markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { companyProfiles, invoices, shops, tenants, user } from "./schema/index.js";

/* Buchhaltung (Sprint H2) gegen wawisys_test, als App-Rolle. */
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

async function shippedOrder(test = false) {
  return withTenant(app, tenant, async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    await addToCart(tx, tenant, cartId, variant, 2);
    const order = await placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: `erika-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test,
      smallBusiness: false,
    });
    await markOrderPaid(tx, tenant, order.id);
    await shipOrder(tx, tenant, order.id, { carrier: "dhl", trackingNumber: null });
    return order;
  });
}

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "acc", email: `acc-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Buchhaltung GmbH",
    slug: `acc-${run}`,
  });
  const otherUser = randomUUID();
  await app.insert(user).values({ id: otherUser, name: "acc2", email: `acc2-${run}@wawisys.test` });
  other = await createTenant(app, {
    ownerUserId: otherUser,
    companyName: "Andere GmbH",
    slug: `acc2-${run}`,
  });
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const productId = await saveProduct(tx, tenant, {
      title: "Decke",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `D-${run}`, ean: null, priceGross: 5950, taxRate: 19 }],
    });
    variant = (await getProduct(tx, productId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 20, reason: "receipt" });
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
  await owner.delete(tenants).where(eq(tenants.id, other));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const settings = { consultantNumber: 29098, clientNumber: 55003, ...defaultAccountingSettings() };

describe("Buchhaltung", () => {
  it("Einstellungen je Firma, durch RLS getrennt", async () => {
    expect(await withTenant(app, tenant, (tx) => getAccountingSettings(tx))).toBeNull();
    await withTenant(app, tenant, (tx) => saveAccountingSettings(tx, tenant, settings));
    await withTenant(app, tenant, (tx) =>
      saveAccountingSettings(tx, tenant, { ...settings, chart: "SKR04", clientNumber: 7 }),
    );
    expect(await withTenant(app, tenant, (tx) => getAccountingSettings(tx))).toMatchObject({
      chart: "SKR04",
      clientNumber: 7,
      revenueAccounts: { "19": 8400 },
    });
    // Die andere Firma sieht nichts und kann nicht für die erste schreiben
    expect(await withTenant(app, other, (tx) => getAccountingSettings(tx))).toBeNull();
    await expect(
      withTenant(app, other, (tx) => saveAccountingSettings(tx, tenant, settings)),
    ).rejects.toThrow();
    // Prüfregeln in der Datenbank
    await expect(
      withTenant(app, other, (tx) =>
        saveAccountingSettings(tx, other, { ...settings, consultantNumber: 12 }),
      ),
    ).rejects.toThrow();
  });

  it("Rechnungen im Zeitraum: Berliner Tage, ohne Testrechnungen, nur die eigene Firma", async () => {
    const a = await shippedOrder();
    const t = await shippedOrder(true);
    const b = await shippedOrder();
    const inv = (id: string) => withTenant(app, tenant, (tx) => createInvoice(tx, tenant, id));
    const first = await inv(a.id);
    await inv(t.id);
    const second = await inv(b.id);
    // 1.12., 00:30 Uhr in Berlin – in UTC noch November
    await owner
      .update(invoices)
      .set({ issuedAt: new Date("2026-11-30T23:30:00Z") })
      .where(eq(invoices.id, first.id));
    await owner
      .update(invoices)
      .set({ issuedAt: new Date("2027-01-01T00:30:00Z") })
      .where(eq(invoices.id, second.id));
    await owner
      .update(invoices)
      .set({ issuedAt: new Date("2026-12-10T10:00:00Z") })
      .where(eq(invoices.test, true));

    const december = await withTenant(app, tenant, (tx) =>
      invoicesInPeriod(tx, { from: "2026-12-01", to: "2026-12-31" }),
    );
    expect(december.map((i) => i.displayNumber)).toEqual([first.displayNumber]);
    expect(december[0]!.data.total.gross).toBe(11900);
    expect(
      await withTenant(app, other, (tx) =>
        invoicesInPeriod(tx, { from: "2026-01-01", to: "2027-12-31" }),
      ),
    ).toEqual([]);
  });
});
