import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { createInvoice, getInvoiceForOrder, InvoiceError } from "./queries/invoices.js";
import { markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { companyProfiles, invoices, shops, tenants, user } from "./schema/index.js";

/* Rechnungen gegen wawisys_test, als App-Rolle. */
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
  await app.insert(user).values({ id: userId, name: "inv", email: `inv-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Rechnung GmbH",
    slug: `inv-${run}`,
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
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Rechnungen", () => {
  it("verlangt die Pflichtangaben im Firmenprofil", async () => {
    const order = await shippedOrder();
    await expect(
      withTenant(app, tenant, (tx) => createInvoice(tx, tenant, order.id)),
    ).rejects.toThrow(/Anschrift, Steuernummer oder USt-ID\./);
    await expect(
      withTenant(app, tenant, (tx) => createInvoice(tx, tenant, order.id)),
    ).rejects.toBeInstanceOf(InvoiceError);
  });

  it("nummeriert fortlaufend, Tests in eigener Reihe, und friert alles ein", async () => {
    await withTenant(app, tenant, (tx) =>
      tx.update(companyProfiles).set({
        street: "Werkstr. 5",
        postalCode: "20095",
        city: "Hamburg",
        taxNumber: "22/123/45678",
      }),
    );
    const a = await shippedOrder();
    const t = await shippedOrder(true);
    const b = await shippedOrder();
    const inv = (id: string) => withTenant(app, tenant, (tx) => createInvoice(tx, tenant, id));
    const first = await inv(a.id);
    const test = await inv(t.id);
    const second = await inv(b.id);
    expect([first.displayNumber, test.displayNumber, second.displayNumber]).toEqual([
      "RE-00001",
      "TEST-00001",
      "RE-00002",
    ]);
    // Zweimal erstellen gibt dieselbe Rechnung
    expect((await inv(a.id)).id).toBe(first.id);
    // 2 × 59,50 € = 119,00 €, ab 50 € versandkostenfrei
    expect(first.data.total).toEqual({ gross: 11900, tax: 1900, net: 10000 });
    expect(first.data.taxGroups).toEqual([{ rate: 19, gross: 11900, tax: 1900, net: 10000 }]);
    expect(first.data.seller.taxNumber).toBe("22/123/45678");
    expect(first.filePath).toBe(`invoices/${tenant}/RE-00001.pdf`);

    // Spätere Änderungen am Firmenprofil ändern die Rechnung nicht
    await withTenant(app, tenant, (tx) => tx.update(companyProfiles).set({ city: "Bremen" }));
    expect(
      (await withTenant(app, tenant, (tx) => getInvoiceForOrder(tx, a.id)))?.data.seller.city,
    ).toBe("Hamburg");
  });

  it("die App kann Rechnungen weder ändern noch löschen", async () => {
    // 42501 = insufficient_privilege (drizzle hängt den Postgres-Fehler als cause an)
    const denied = { cause: { code: "42501" } };
    await expect(
      withTenant(app, tenant, (tx) => tx.update(invoices).set({ displayNumber: "X" })),
    ).rejects.toMatchObject(denied);
    await expect(withTenant(app, tenant, (tx) => tx.delete(invoices))).rejects.toMatchObject(
      denied,
    );
  });
});
