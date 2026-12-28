import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { createCart } from "./queries/cart.js";
import {
  listAcceptances,
  missingAcceptances,
  recordAcceptances,
} from "./queries/legal-acceptance.js";
import {
  createWithdrawal,
  deleteStaleCarts,
  getLegalPages,
  saveLegalPage,
  setShopIndexing,
  setShopLive,
  shopReadiness,
} from "./queries/legal.js";
import { createTenant } from "./queries/tenants.js";
import {
  carts,
  companyProfiles,
  jobs,
  orders,
  shops,
  subscriptions,
  tenants,
  user,
  withdrawals,
} from "./schema/index.js";

/* Rechtstexte, Livegang und Aufräumen alter Körbe gegen wawisys_test, als App-Rolle. */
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

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("legal-a");
  other = await makeTenant("legal-b");
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const long = (word: string) => `${word} `.repeat(60);

describe("Rechtstexte und Livegang", () => {
  it("speichert Texte je Tenant", async () => {
    await withTenant(app, tenant, (tx) => saveLegalPage(tx, tenant, "terms", "AGB A"));
    await withTenant(app, tenant, (tx) => saveLegalPage(tx, tenant, "terms", "AGB B"));
    expect((await withTenant(app, tenant, (tx) => getLegalPages(tx))).terms).toBe("AGB B");
    expect((await withTenant(app, other, (tx) => getLegalPages(tx))).terms).toBe("");
  });

  it("öffnet erst, wenn alle Pflichtpunkte erledigt sind", async () => {
    const open = await withTenant(app, tenant, (tx) => setShopLive(tx, true));
    expect(open?.map((i) => i.key)).toEqual([
      "plan",
      "company",
      "terms",
      "withdrawal",
      "privacy",
      "payment",
    ]);
    await withTenant(app, tenant, async (tx) => {
      await tx.update(companyProfiles).set({
        street: "Werkstr. 5",
        postalCode: "20095",
        city: "Hamburg",
        email: "shop@example.com",
        vatId: "DE123456789",
        iban: "DE89370400440532013000",
      });
      for (const kind of ["terms", "withdrawal", "privacy"] as const) {
        await saveLegalPage(tx, tenant, kind, long(kind));
      }
    });
    // Alles erledigt außer dem Abo: noch nicht eröffnen (kein Shop ohne Tarif, Len 27.10.)
    expect(
      (await withTenant(app, tenant, (tx) => setShopLive(tx, true)))?.map((i) => i.key),
    ).toEqual(["plan"]);
    await withTenant(app, tenant, (tx) =>
      tx.insert(subscriptions).values({
        tenantId: tenant,
        plan: "start",
        billing: "monthly",
        netCents: 190,
        status: "active",
      }),
    );
    const items = await withTenant(app, tenant, (tx) => shopReadiness(tx));
    expect(items.filter((i) => !i.done).map((i) => [i.key, i.required])).toEqual([
      ["products", false],
    ]);
    expect(items.find((i) => i.key === "plan")?.hint).toBe("Start aktiv.");
    expect(await withTenant(app, tenant, (tx) => setShopLive(tx, true))).toBeNull();
    const [shop] = await withTenant(app, tenant, (tx) => tx.select().from(shops));
    expect(shop?.status).toBe("live");
    await withTenant(app, tenant, (tx) => setShopLive(tx, false));
    expect((await withTenant(app, tenant, (tx) => tx.select().from(shops)))[0]?.status).toBe(
      "draft",
    );
  });

  it("schaltet die Aufnahme in Suchmaschinen nur im eigenen Shop aus", async () => {
    const indexing = async (id: string) =>
      (await withTenant(app, id, (tx) => tx.select().from(shops)))[0]?.searchIndexing;
    expect(await indexing(tenant)).toBe(true);
    await withTenant(app, tenant, (tx) => setShopIndexing(tx, false));
    expect(await indexing(tenant)).toBe(false);
    expect(await indexing(other)).toBe(true);
    await withTenant(app, tenant, (tx) => setShopIndexing(tx, true));
    expect(await indexing(tenant)).toBe(true);
  });

  it("löscht nur alte Körbe, über alle Tenants", async () => {
    const [shopA] = await withTenant(app, tenant, (tx) => tx.select().from(shops));
    const [shopB] = await withTenant(app, other, (tx) => tx.select().from(shops));
    const fresh = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopA!.id));
    const oldA = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopA!.id));
    const oldB = await withTenant(app, other, (tx) => createCart(tx, other, shopB!.id));
    await owner
      .update(carts)
      .set({ updatedAt: sql`now() - interval '31 days'` })
      .where(sql`${carts.id} in (${oldA}, ${oldB})`);
    expect(await deleteStaleCarts(app, 30)).toBeGreaterThanOrEqual(2);
    const left = await owner.select({ id: carts.id }).from(carts).where(eq(carts.tenantId, tenant));
    expect(left.map((c) => c.id)).toContain(fresh);
    expect(left.map((c) => c.id)).not.toContain(oldA);
  });

  it("Widerruf: Bestellung zuordnen, Mails einreihen, nicht änderbar", async () => {
    const [shop] = await withTenant(app, tenant, (tx) => tx.select().from(shops));
    const address = {
      name: "Eva",
      street: "A 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    };
    const [order] = await owner
      .insert(orders)
      .values({
        tenantId: tenant,
        shopId: shop!.id,
        number: 1001,
        email: "eva@example.com",
        billingAddress: address,
        shippingAddress: address,
        subtotal: 1000,
        shippingCost: 0,
        total: 1000,
        paymentProvider: "prepayment",
        statusToken: `tok-${run}-withdrawal-xyz`,
      })
      .returning();
    const matched = await withTenant(app, tenant, (tx) =>
      createWithdrawal(tx, tenant, {
        name: "Eva Muster",
        contract: "Bestellung Nr. 1001",
        email: " Eva@Example.com ",
        details: "",
      }),
    );
    expect(matched.orderId).toBe(order!.id);
    const unmatched = await withTenant(app, tenant, (tx) =>
      createWithdrawal(tx, tenant, {
        name: "X",
        contract: "1001",
        email: "x@example.com",
        details: "",
      }),
    );
    expect(unmatched.orderId).toBeNull();
    const mails = await withTenant(app, tenant, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, "mail")),
    );
    expect(
      mails.filter((j) => (j.payload as { withdrawalId?: string }).withdrawalId === matched.id),
    ).toHaveLength(2);
    await expect(
      withTenant(app, tenant, (tx) => tx.update(withdrawals).set({ name: "Y" })),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    expect(await withTenant(app, other, (tx) => tx.select().from(withdrawals))).toEqual([]);
  });
});

describe("Zustimmung zu AGB und AVV", () => {
  it("speichert je Stand einmal und meldet, was beim neuen Stand fehlt", async () => {
    const id = randomUUID();
    await app.insert(user).values({ id, name: "zust", email: `zust-${run}@wawisys.test` });
    const v1 = { terms: "2026-10-27", dpa: "2026-10-27" };
    expect(await missingAcceptances(app, id, v1)).toEqual(["terms", "dpa"]);
    await recordAcceptances(app, id, v1);
    await recordAcceptances(app, id, v1);
    expect(await listAcceptances(app, id)).toHaveLength(2);
    expect(await missingAcceptances(app, id, v1)).toEqual([]);
    expect(await missingAcceptances(app, id, { ...v1, dpa: "2027-01-01" })).toEqual(["dpa"]);
  });
});
