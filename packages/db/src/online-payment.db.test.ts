import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { onlineAccessFor, sealOnlineCredentials } from "./online-payment.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { shopReadiness } from "./queries/legal.js";
import { applyPaymentStatus, placeOrder, setOrderPayment } from "./queries/orders.js";
import {
  getPaymentAccount,
  onlinePaymentTenants,
  openOnlinePaymentOrders,
  savePaymentAccount,
} from "./queries/payments.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { secretKeysFromEnv } from "./secret-box.js";
import { shops, tenants, user } from "./schema/index.js";

/* PayPal und Stripe: Zugang verschlüsselt, offene Zahlungen für den Abgleich, Livegang-Liste. */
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
const keys = secretKeysFromEnv({}, "test-secret-online-payment-0123456789");
const urls = {
  stripe: "http://stripe.test",
  paypalLive: "http://paypal.test",
  paypalSandbox: "http://sandbox.paypal.test",
};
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

async function place(provider: string) {
  return withTenant(app, tenant, async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    await addToCart(tx, tenant, cartId, variant, 1);
    return placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: `kunde-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: provider,
      note: "",
      test: true,
      smallBusiness: false,
      awaitPayment: true,
    });
  });
}

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("onl-a");
  other = await makeTenant("onl-b");
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const productId = await saveProduct(tx, tenant, {
      title: "Kerze",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `KZ-${run}`, ean: null, priceGross: 1500, taxRate: 19 }],
    });
    variant = (await getProduct(tx, productId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("PayPal und Stripe", () => {
  it("speichert Zugangsdaten verschlüsselt und liest sie wieder", async () => {
    const sealed = sealOnlineCredentials(
      "paypal",
      { key: "client-aaaaaaaaaaaaaaaaaaaa1234", secret: "geheim-bbbbbbbbbbbbbbbbbbbbbb" },
      tenant,
      keys,
    );
    expect(sealed.secretEncrypted).not.toContain("geheim");
    expect(sealed.keyHint).toBe("1234");
    await withTenant(app, tenant, (tx) =>
      savePaymentAccount(tx, tenant, { provider: "paypal", mode: "live", ...sealed }),
    );
    const account = await withTenant(app, tenant, (tx) => getPaymentAccount(tx, "paypal"));
    expect(onlineAccessFor(account!, keys, urls)).toMatchObject({
      provider: "paypal",
      mode: "live",
      key: "client-aaaaaaaaaaaaaaaaaaaa1234",
      secret: "geheim-bbbbbbbbbbbbbbbbbbbbbb",
    });
    // Andere Firma sieht den Zugang nicht
    expect(await withTenant(app, other, (tx) => getPaymentAccount(tx, "paypal"))).toBeNull();
    // Live-Zugang zählt in der Livegang-Liste als Zahlart
    const items = await withTenant(app, tenant, (tx) => shopReadiness(tx));
    expect(items.find((i) => i.key === "payment")?.done).toBe(true);
  });

  it("findet offene Zahlungen für den Abgleich, nicht Vorkasse und nicht Erledigtes", async () => {
    const paypal = await place("paypal");
    const stripe = await place("stripe");
    const prepayment = await place("prepayment");
    await withTenant(app, tenant, async (tx) => {
      await setOrderPayment(tx, paypal.id, { ref: "5O190127TN364715T", status: "CREATED" });
      await setOrderPayment(tx, stripe.id, { ref: "cs_test_abc", status: "open" });
    });
    expect(await onlinePaymentTenants(app)).toContain(tenant);
    expect(await onlinePaymentTenants(app)).not.toContain(other);
    const open = await withTenant(app, tenant, (tx) => openOnlinePaymentOrders(tx));
    expect(open.map((o) => o.id).sort()).toEqual([paypal.id, stripe.id].sort());
    expect(open.map((o) => o.id)).not.toContain(prepayment.id);
    // Andere Firma sieht nichts
    expect(await withTenant(app, other, (tx) => openOnlinePaymentOrders(tx))).toEqual([]);

    await withTenant(app, tenant, async (tx) => {
      expect(await applyPaymentStatus(tx, tenant, paypal.id, "paid")).toBe("paid");
      expect(await applyPaymentStatus(tx, tenant, stripe.id, "expired")).toBe("cancelled");
    });
    expect(await onlinePaymentTenants(app)).not.toContain(tenant);
  });
});
