import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant, type Tx } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  applyPaypalState,
  BILLING_MAIL_JOB,
  billingTenants,
  claimSwitch,
  closeShopForBilling,
  createPendingSubscription,
  endReplacedSubscription,
  pendingSwitches,
  releaseSwitch,
  setSubscriptionPaypalId,
  tenantBilling,
} from "./queries/billing.js";
import { saveProduct, type ProductInput } from "./queries/catalog.js";
import { LimitError, tenantLimits } from "./queries/limits.js";
import { createInvitation } from "./queries/team.js";
import { createTenant } from "./queries/tenants.js";
import { countOrdersThisMonth, usage } from "./queries/usage.js";
import {
  companyProfiles,
  jobs,
  orders,
  products,
  shops,
  subscriptions,
  tenants,
  user,
} from "./schema/index.js";

/* Grenzen und Tarifwechsel (Sprint T2) gegen wawisys_test, als App-Rolle. */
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
const ids: string[] = [];
let userId = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  userId = id;
  const tenant = await createTenant(app, {
    ownerUserId: id,
    companyName: label,
    slug: `${label}-${run}`,
  });
  ids.push(tenant);
  // Ein Tarif braucht die Anschrift der Firma (T3)
  await withTenant(app, tenant, (tx) =>
    tx
      .update(companyProfiles)
      .set({ street: "Teststraße 1", postalCode: "20095", city: "Hamburg" }),
  );
  return tenant;
}

const product = (title: string): ProductInput => ({
  title,
  description: "",
  categoryId: null,
  active: true,
  options: [],
  variants: [
    { optionValues: {}, sku: `${title}-${run}`, ean: null, priceGross: 1000, taxRate: 19 },
  ],
});

/** Abo direkt als bestätigt anlegen – wie nach Rückkehr und Abgleich mit PayPal */
async function subscribe(
  tenant: string,
  plan: "start" | "shop" | "team",
  billing: "monthly" | "yearly",
  paidUntil = new Date(Date.now() + 20 * 86_400_000),
) {
  return withTenant(app, tenant, async (tx) => {
    const row = await createPendingSubscription(tx, tenant, { plan, billing, userId });
    await setSubscriptionPaypalId(tx, row.id, `I-${randomUUID().slice(0, 12)}`);
    return applyPaypalState(tx, row.id, { status: "ACTIVE", nextBilling: paidUntil });
  });
}

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  if (ids.length) await owner.delete(tenants).where(sql`${tenants.id} in ${ids}`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Grenzen", () => {
  it("ohne Abo gelten die Grenzen von Start, intern keine", async () => {
    const tenant = await makeTenant("grenze-a");
    const limits = await withTenant(app, tenant, (tx) => tenantLimits(tx));
    expect(limits).toMatchObject({ plan: null, limits: { products: 50, users: 1, api: false } });
    await owner.update(tenants).set({ plan: "internal" }).where(eq(tenants.id, tenant));
    const internal = await withTenant(app, tenant, (tx) => tenantLimits(tx));
    expect(internal.limits).toMatchObject({ products: null, api: true, badge: false });
  });

  it("Artikel: der 51. wird abgelehnt, Ändern geht weiter", async () => {
    const tenant = await makeTenant("grenze-b");
    const shopId = (await withTenant(app, tenant, (tx) => tx.select().from(shops)))[0]!.id;
    expect(shopId).toBeTruthy();
    // 49 direkt, den 50. über saveProduct
    await owner.insert(products).values(
      Array.from({ length: 49 }, (_, i) => ({
        tenantId: tenant,
        slug: `a-${i}`,
        title: `A ${i}`,
      })),
    );
    const id = await withTenant(app, tenant, (tx) => saveProduct(tx, tenant, product("fuenfzig")));
    await expect(
      withTenant(app, tenant, (tx) => saveProduct(tx, tenant, product("zuviel"))),
    ).rejects.toThrow(LimitError);
    await withTenant(app, tenant, (tx) =>
      saveProduct(tx, tenant, { ...product("fuenfzig"), id, title: "Neu" }),
    );
    // Tarif Shop hebt die Grenze sofort auf
    await subscribe(tenant, "shop", "monthly");
    await withTenant(app, tenant, (tx) => saveProduct(tx, tenant, product("einundfuenfzig")));
    expect((await withTenant(app, tenant, (tx) => usage(tx))).products).toBe(51);
  });

  it("Nutzer: Start nur der Inhaber, Shop zwei inklusive offener Einladungen", async () => {
    const tenant = await makeTenant("grenze-c");
    const invite = (tx: Tx, email: string) =>
      createInvitation(tx, tenant, {
        email,
        role: "shipping",
        invitedBy: userId,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 86_400_000),
      });
    await expect(
      withTenant(app, tenant, (tx) => invite(tx, `x-${run}@wawisys.test`)),
    ).rejects.toThrow("nur einen Nutzer");
    await subscribe(tenant, "shop", "monthly");
    await withTenant(app, tenant, (tx) => invite(tx, `x-${run}@wawisys.test`));
    // Dieselbe Adresse noch einmal ersetzt die Einladung und zählt nicht doppelt
    await withTenant(app, tenant, (tx) => invite(tx, `x-${run}@wawisys.test`));
    await expect(
      withTenant(app, tenant, (tx) => invite(tx, `y-${run}@wawisys.test`)),
    ).rejects.toThrow("höchstens 2 Nutzer");
  });

  it("Bestellungen: Testbestellungen zählen nicht", async () => {
    const tenant = await makeTenant("grenze-d");
    const shopId = (await withTenant(app, tenant, (tx) => tx.select().from(shops)))[0]!.id;
    const address = {
      name: "E",
      street: "A 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    };
    await owner.insert(orders).values(
      [false, false, true].map((test, i) => ({
        tenantId: tenant,
        shopId,
        number: 1001 + i,
        email: "e@example.com",
        billingAddress: address,
        shippingAddress: address,
        subtotal: 100,
        shippingCost: 0,
        total: 100,
        paymentProvider: "prepayment",
        statusToken: `tok-${run}-${i}-limit-xyz`,
        test,
      })),
    );
    expect(await withTenant(app, tenant, (tx) => countOrdersThisMonth(tx))).toBe(2);
  });
});

describe("Tarifwechsel", () => {
  it("Upgrade: sofort, mit Verweis auf das alte; der Wechsel läuft genau einmal", async () => {
    const tenant = await makeTenant("wechsel-a");
    const old = await subscribe(tenant, "start", "yearly");
    const next = await subscribe(tenant, "team", "monthly");
    expect(next).toMatchObject({ replacesId: old.id, startsAt: null });
    // Beide gelten noch – das neuere zählt
    expect((await withTenant(app, tenant, (tx) => tenantBilling(tx))).current?.plan).toBe("team");
    expect((await withTenant(app, tenant, (tx) => pendingSwitches(tx))).map((r) => r.id)).toEqual([
      next.id,
    ]);
    expect(await withTenant(app, tenant, (tx) => claimSwitch(tx, old.id))).not.toBeNull();
    expect(await withTenant(app, tenant, (tx) => claimSwitch(tx, old.id))).toBeNull();
    await withTenant(app, tenant, (tx) => releaseSwitch(tx, old.id));
    expect(await withTenant(app, tenant, (tx) => claimSwitch(tx, old.id))).not.toBeNull();
    await withTenant(app, tenant, (tx) => endReplacedSubscription(tx, old.id, 950));
    const billing = await withTenant(app, tenant, (tx) => tenantBilling(tx));
    expect(billing.history.find((r) => r.id === old.id)).toMatchObject({ refundCents: 950 });
    expect(await withTenant(app, tenant, (tx) => pendingSwitches(tx))).toEqual([]);
  });

  it("Downgrade: erst zum Laufzeitende, nur wenn die Grenzen passen", async () => {
    const tenant = await makeTenant("wechsel-b");
    const until = new Date(Date.now() + 10 * 86_400_000);
    await subscribe(tenant, "shop", "monthly", until);
    await owner.insert(products).values(
      Array.from({ length: 51 }, (_, i) => ({
        tenantId: tenant,
        slug: `b-${i}`,
        title: `B ${i}`,
      })),
    );
    await expect(subscribe(tenant, "start", "monthly")).rejects.toThrow("51 Artikel");
    await owner.delete(products).where(eq(products.tenantId, tenant));
    const next = await subscribe(tenant, "start", "monthly");
    expect(next.startsAt).toEqual(until);
    const billing = await withTenant(app, tenant, (tx) => tenantBilling(tx));
    expect(billing.current?.plan).toBe("shop");
    expect(billing.upcoming?.id).toBe(next.id);
    // Nach dem Laufzeitende gilt der kleinere Tarif
    const later = await withTenant(app, tenant, (tx) =>
      tenantBilling(tx, new Date(until.getTime() + 60_000)),
    );
    expect(later.current?.plan).toBe("start");
    // Ein geplanter Wechsel blockiert weitere
    await expect(subscribe(tenant, "team", "monthly")).rejects.toThrow("schon geplant");
  });

  it("offene Zahlung: kein Wechsel", async () => {
    const tenant = await makeTenant("wechsel-c");
    const row = await subscribe(tenant, "start", "monthly");
    await withTenant(app, tenant, (tx) =>
      applyPaypalState(tx, row.id, { status: "SUSPENDED", nextBilling: null }),
    );
    await expect(subscribe(tenant, "shop", "monthly")).rejects.toThrow("Zahlung ist offen");
  });
});

describe("Lauf der Abrechnung", () => {
  it("findet Firmen mit Abo oder offenem Shop, schließt den Shop einmal mit Mail", async () => {
    const tenant = await makeTenant("lauf-a");
    expect(await billingTenants(app)).not.toContain(tenant);
    await owner.update(shops).set({ status: "live" }).where(eq(shops.tenantId, tenant));
    expect(await billingTenants(app)).toContain(tenant);
    expect(await withTenant(app, tenant, (tx) => closeShopForBilling(tx, tenant, "ended"))).toBe(
      true,
    );
    expect(await withTenant(app, tenant, (tx) => closeShopForBilling(tx, tenant, "ended"))).toBe(
      false,
    );
    const mails = await withTenant(app, tenant, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, BILLING_MAIL_JOB)),
    );
    expect(mails.map((m) => m.payload)).toEqual([{ template: "shop_closed", reason: "ended" }]);
    const [shop] = await withTenant(app, tenant, (tx) => tx.select().from(shops));
    expect(shop?.status).toBe("draft");
    // Eine Firma sieht über die Funktion keine fremden Abos
    const rows = await withTenant(app, tenant, (tx) => tx.select().from(subscriptions));
    expect(rows).toEqual([]);
  });
});
