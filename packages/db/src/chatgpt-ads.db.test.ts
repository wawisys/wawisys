import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { installApp, isAppInstalled } from "./queries/apps.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  CHATGPT_ADS_APP_ID,
  CHATGPT_ADS_JOB,
  activeChatgptAdsSettings,
  ensureChatgptAdsSettings,
  getConversionContext,
  listConversions,
  listFeedProducts,
  recordConversionTouch,
  resetConversion,
  updateChatgptAdsSettings,
} from "./queries/chatgpt-ads.js";
import { markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { chatgptAdsConversions, jobs, shops, tenants, user } from "./schema/index.js";

/* App „ChatGPT Ads“ gegen wawisys_test, als App-Rolle. */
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
let ownerUser = "";

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

const touch = (consent: boolean) => ({
  consent,
  oppref: "opp_1",
  obref: "ob_1",
  ipAddress: "203.0.113.1",
  userAgent: "Mozilla/5.0",
  sourceUrl: "https://shop.test/kasse",
});

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  const tenantId = await createTenant(app, {
    ownerUserId: id,
    companyName: label,
    slug: `${label}-${run}`,
  });
  return { tenantId, userId: id };
}

async function placeWith(consent: boolean) {
  return withTenant(app, tenant, async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    await addToCart(tx, tenant, cartId, variant, 1);
    const order = await placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: `kunde-${run}@example.com`,
      phone: "0171 2345678",
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
    });
    const recorded = await recordConversionTouch(tx, tenant, order.id, touch(consent));
    return { order, recorded };
  });
}

const conversion = (orderId: string) =>
  owner
    .select()
    .from(chatgptAdsConversions)
    .where(eq(chatgptAdsConversions.orderId, orderId))
    .then((rows) => rows[0]);

const adsJobs = (orderId: string) =>
  owner
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.tenantId, tenant),
        eq(jobs.type, CHATGPT_ADS_JOB),
        sql`${jobs.payload} ->> 'orderId' = ${orderId}`,
      ),
    );

beforeAll(async () => {
  await runMigrations(owner);
  const a = await makeTenant("ads-a");
  tenant = a.tenantId;
  ownerUser = a.userId;
  other = (await makeTenant("ads-b")).tenantId;
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const productId = await saveProduct(tx, tenant, {
      title: "Tischset",
      description: "Aus Filz",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `TS-${run}`, ean: null, priceGross: 3900, taxRate: 19 }],
    });
    variant = (await getProduct(tx, productId))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 20, reason: "receipt" });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("ChatGPT Ads", () => {
  it("erfasst nichts ohne installierte und eingerichtete App", async () => {
    const { recorded } = await placeWith(true);
    expect(recorded).toBe(false);
    await withTenant(app, tenant, async (tx) => {
      const settings = await ensureChatgptAdsSettings(tx, tenant);
      expect(settings.feedToken).toMatch(/^[a-z0-9]{32}$/);
      expect(await activeChatgptAdsSettings(tx)).toBeNull();
      await installApp(tx, tenant, {
        appId: CHATGPT_ADS_APP_ID,
        permissions: ["products:read", "orders:read"],
        userId: ownerUser,
        role: "owner",
      });
      // Installiert, aber Tracking noch aus
      expect((await activeChatgptAdsSettings(tx))?.conversionsEnabled).toBe(false);
    });
    expect((await placeWith(true)).recorded).toBe(false);
  });

  it("sendet je Bestellung genau einmal beim ersten passenden Status", async () => {
    await withTenant(app, tenant, (tx) =>
      updateChatgptAdsSettings(
        tx,
        tenant,
        {
          conversionsEnabled: true,
          pixelId: "TXa1",
          apiKeyEncrypted: "versiegelt",
          sendOn: ["paid", "shipped"],
        },
        ownerUser,
      ),
    );
    const { order, recorded } = await placeWith(true);
    expect(recorded).toBe(true);
    expect(await conversion(order.id)).toMatchObject({
      status: "waiting",
      consent: true,
      oppref: "opp_1",
      ipAddress: "203.0.113.1",
    });
    expect(await adsJobs(order.id)).toHaveLength(0);

    await withTenant(app, tenant, (tx) => markOrderPaid(tx, tenant, order.id));
    expect(await conversion(order.id)).toMatchObject({
      status: "queued",
      trigger: "paid",
      validateOnly: true,
    });
    await withTenant(app, tenant, (tx) =>
      shipOrder(tx, tenant, order.id, { carrier: "dhl", trackingNumber: "1" }),
    );
    expect(await adsJobs(order.id)).toHaveLength(1);

    const context = await withTenant(app, tenant, (tx) => getConversionContext(tx, order.id));
    expect(context?.items).toEqual([{ sku: `TS-${run}`, title: "Tischset", quantity: 1 }]);
    expect(context?.order.total).toBeGreaterThan(3900);
  });

  it("sendet mit Status „neu“ gleich beim Checkout", async () => {
    await withTenant(app, tenant, (tx) =>
      updateChatgptAdsSettings(tx, tenant, { sendOn: ["new"] }, ownerUser),
    );
    const { order } = await placeWith(true);
    expect(await conversion(order.id)).toMatchObject({ status: "queued", trigger: "new" });
    expect(await adsJobs(order.id)).toHaveLength(1);
  });

  it("überspringt ohne Einwilligung und speichert dann keine Cookies und keine IP", async () => {
    const { order } = await placeWith(false);
    expect(await conversion(order.id)).toMatchObject({
      status: "skipped",
      consent: false,
      oppref: null,
      obref: null,
      ipAddress: null,
      userAgent: null,
    });
    expect(await adsJobs(order.id)).toHaveLength(0);

    // Consent-Pflicht aus: erneut senden plant die Übertragung ein (ohne Cookies)
    await withTenant(app, tenant, async (tx) => {
      await updateChatgptAdsSettings(tx, tenant, { consentRequired: false }, ownerUser);
      expect(await resetConversion(tx, tenant, order.id)).toBe(true);
    });
    expect(await conversion(order.id)).toMatchObject({ status: "queued", trigger: "new" });
    expect(await adsJobs(order.id)).toHaveLength(1);
  });

  it("listet Protokoll und Feed nur für die eigene Firma", async () => {
    const own = await withTenant(app, tenant, (tx) => listConversions(tx));
    expect(own.length).toBe(3);
    expect(own.every((c) => c.tenantId === tenant)).toBe(true);
    const open = await withTenant(app, tenant, (tx) => listConversions(tx, { open: true }));
    expect(open.map((c) => c.status).every((s) => s === "queued" || s === "waiting")).toBe(true);

    const feed = await withTenant(app, tenant, (tx) => listFeedProducts(tx));
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ title: "Tischset", membersOnly: false, box: false });
    expect(feed[0]!.variants[0]).toMatchObject({
      sku: `TS-${run}`,
      priceGross: 3900,
      stock: 15,
      weight: null,
      contentAmount: null,
      contentUnit: null,
    });
    // Google Shopping (eigene App): installiert nur, was die Firma installiert hat
    await withTenant(app, tenant, async (tx) => {
      expect(await isAppInstalled(tx, "chatgpt-ads")).toBe(true);
      expect(await isAppInstalled(tx, "google-shopping")).toBe(false);
    });

    await withTenant(app, other, async (tx) => {
      expect(await listConversions(tx)).toEqual([]);
      expect(await listFeedProducts(tx)).toEqual([]);
      expect(await isAppInstalled(tx, "chatgpt-ads")).toBe(false);
      expect(await activeChatgptAdsSettings(tx)).toBeNull();
    });
  });
});
