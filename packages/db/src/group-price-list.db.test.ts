import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  listGroupPrices,
  saveCustomerGroup,
  setFixedTier,
  setGroupPrice,
  setPriceTier,
} from "./queries/customer-groups.js";
import {
  applyGroupPrices,
  groupPriceList,
  planGroupPrices,
  type GroupPriceInput,
} from "./queries/group-price-list.js";
import { createTenant } from "./queries/tenants.js";
import { tenants, user } from "./schema/index.js";

/* Preisliste einer Kundengruppe (Sprint C17): planen, anwenden, auslesen. */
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
  const label = `preisliste-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const product = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Kaffee",
      description: "",
      categoryId: null,
      active: true,
      options: [{ name: "Größe", values: ["250 g", "1 kg"] }],
      variants: [
        {
          optionValues: { Größe: "250 g" },
          sku: `K250-${run}-${label}`,
          ean: null,
          priceGross: 1000,
          taxRate: 7,
        },
        {
          optionValues: { Größe: "1 kg" },
          sku: `K1000-${run}-${label}`,
          ean: null,
          priceGross: 3210,
          taxRate: 7,
        },
      ],
    });
    const p = (await getProduct(tx, id))!;
    return { id, small: p.variants[0]!, big: p.variants[1]! };
  });
  const group = await inTenant((tx) =>
    saveCustomerGroup(tx, tenant, { name: "Händler", percent: 0, showNet: true }),
  );
  const apply = (rows: GroupPriceInput[], net = false) =>
    inTenant(async (tx) => {
      const plan = await planGroupPrices(tx, group, rows, { net });
      await applyGroupPrices(tx, tenant, group, plan);
      return plan;
    });
  const list = (all = false) => inTenant((tx) => groupPriceList(tx, group, { all }));
  return { tenant, inTenant, product, group, apply: apply, list };
}

describe("Preisliste einer Kundengruppe", () => {
  it("setzt, ändert und entfernt Preise und Staffeln; Fehlendes bleibt", async () => {
    const s = await setup();
    const { small, big } = s.product;
    expect(await s.list()).toEqual([]);
    expect((await s.list(true)).map((r) => r.sku)).toEqual([small.sku, big.sku]);

    const plan = await s.apply([
      {
        line: 2,
        sku: small.sku,
        price: 800,
        tiers: [
          { minQuantity: 10, priceGross: 750 },
          { minQuantity: 20, percent: 30 },
        ],
      },
      { line: 3, sku: big.sku, price: 3000 },
    ]);
    expect(plan.problems).toEqual([]);
    const rows = await s.list();
    expect(rows.map((r) => [r.sku, r.priceGross, r.tiers])).toEqual([
      [
        small.sku,
        800,
        [
          { minQuantity: 10, priceGross: 750 },
          { minQuantity: 20, percent: 30 },
        ],
      ],
      [big.sku, 3000, [{ minQuantity: 20, percent: 30 }]],
    ]);

    // Nur der Preis: die Staffel bleibt. null entfernt, der andere Artikel bleibt.
    await s.apply([{ line: 2, sku: small.sku, price: null }]);
    let after = await s.list();
    expect(after[0]).toMatchObject({ priceGross: null, tiers: rows[0]!.tiers });
    expect(after[1]!.priceGross).toBe(3000);
    await s.apply([{ line: 2, sku: small.sku, tiers: [] }]);
    after = await s.list();
    expect(after.map((r) => [r.sku, r.priceGross, r.tiers])).toEqual([[big.sku, 3000, []]]);
  });

  it("nennt fehlerhafte Zeilen und wirkungslose Preise", async () => {
    const s = await setup();
    const { small, big } = s.product;
    const plan = await s.apply([
      { line: 2, sku: "gibt-es-nicht", price: 100 },
      { line: 3, sku: small.sku, price: 1000, tiers: [{ minQuantity: 10, percent: 5 }] },
      { line: 4, sku: small.sku, price: 900 },
      { line: 5, sku: big.sku, tiers: [{ minQuantity: 10, percent: 6 }] },
    ]);
    expect(plan.problems.map((p) => p.line)).toEqual([2, 4, 5]);
    expect(plan.problems[1]!.message).toContain("Zeile 3");
    expect(plan.problems[2]!.message).toContain("alle Varianten");
    expect(plan.ineffective).toEqual([small.sku]);
    const fixed = await s.apply([
      { line: 2, sku: big.sku, tiers: [{ minQuantity: 10, priceGross: 3210 }] },
    ]);
    expect(fixed.problems).toHaveLength(1);
    expect((await s.list()).map((r) => r.priceGross)).toEqual([1000, null]);
  });

  it("netto: rechnet die MwSt. dazu, Hin- und Rückweg verschiebt keinen Cent", async () => {
    const s = await setup();
    const { small, big } = s.product;
    // 7 %: 8,00 € netto = 8,56 € brutto
    await s.apply([{ line: 2, sku: small.sku, price: 800 }], true);
    expect((await s.list())[0]!.priceGross).toBe(856);
    // Jeder gespeicherte Bruttocent bleibt, wenn sein Nettobetrag unverändert zurückkommt
    for (let gross = 100; gross < 130; gross++) {
      await s.inTenant(async (tx) => {
        await setGroupPrice(tx, s.tenant, s.group, big.sku, gross);
        const net = Math.round((gross * 100) / 107);
        const plan = await planGroupPrices(tx, s.group, [{ line: 2, sku: big.sku, price: net }], {
          net: true,
        });
        expect(plan.changes[0]!.price).toBe(gross);
      });
    }
  });

  it("lässt andere Gruppen, Stufen für alle und fremde Firmen in Ruhe", async () => {
    const s = await setup();
    const other = await setup();
    const { small } = s.product;
    await s.inTenant(async (tx) => {
      await setPriceTier(tx, s.tenant, s.product.id, { groupId: null, minQuantity: 5, percent: 3 });
      await setFixedTier(tx, s.tenant, {
        variantId: small.id,
        groupId: null,
        minQuantity: 5,
        priceGross: 900,
      });
    });
    const foreign = await s.apply([{ line: 2, sku: other.product.small.sku, price: 100 }]);
    expect(foreign.problems).toHaveLength(1);
    await s.apply([{ line: 2, sku: small.sku, price: 500, tiers: [] }]);
    expect(await s.list()).toHaveLength(1);
    expect(await other.list()).toEqual([]);
    expect(await s.inTenant((tx) => listGroupPrices(tx, s.group))).toHaveLength(1);
  });
});
