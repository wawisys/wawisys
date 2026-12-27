import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct, type ProductInput } from "./queries/catalog.js";
import { lowestPrices, priceHistoryFor } from "./queries/prices.js";
import { createTenant } from "./queries/tenants.js";
import { priceHistory, products, tenants, user, variants } from "./schema/index.js";

/* Grundpreis-Inhalt, Art des Datums und Preisverlauf (KI Automat Sprint 1) */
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
  for (const id of created) await owner.delete(tenants).where(eq(tenants.id, id));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

async function setup() {
  const userId = randomUUID();
  const label = `preis-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return { tenant, inTenant };
}

const kekse = (sku: string, priceGross: number): ProductInput => ({
  title: "Butterkekse",
  description: "",
  categoryId: null,
  active: true,
  options: [],
  variants: [
    {
      optionValues: {},
      sku,
      ean: null,
      priceGross,
      taxRate: 7,
      content: { amount: 200_000, unit: "g" },
    },
  ],
});

describe("Preisverlauf und Grundpreis", () => {
  it("schreibt jede Preisänderung mit, nicht aber andere Änderungen", async () => {
    const s = await setup();
    const sku = `KEKS-${run}`;
    const id = await s.inTenant((tx) => saveProduct(tx, s.tenant, kekse(sku, 299)));
    const variant = (await s.inTenant((tx) => getProduct(tx, id)))!.variants[0]!;
    expect([variant.contentAmount, variant.contentUnit]).toEqual([200_000, "g"]);
    expect((await s.inTenant((tx) => getProduct(tx, id)))!.expiryType).toBe("best_before");

    // Gleicher Preis (z. B. nur Titel geändert): keine neue Zeile
    const again = { ...kekse(sku, 299), id, title: "Butterkekse fein" };
    again.variants[0]!.id = variant.id;
    await s.inTenant((tx) => saveProduct(tx, s.tenant, again));
    const cheaper = { ...again, variants: [{ ...again.variants[0]!, priceGross: 249 }] };
    await s.inTenant((tx) => saveProduct(tx, s.tenant, cheaper));
    const back = { ...again, variants: [{ ...again.variants[0]!, priceGross: 329 }] };
    await s.inTenant((tx) => saveProduct(tx, s.tenant, back));

    const history = await s.inTenant((tx) => priceHistoryFor(tx, variant.id));
    expect(history.map((p) => p.priceGross)).toEqual([329, 249, 299]);
    expect((await s.inTenant((tx) => lowestPrices(tx, [variant.id]))).get(variant.id)).toBe(249);

    // Ein Preis, der vor dem Zeitraum begann und zu Beginn noch galt, zählt mit
    for (const [price, days] of [
      [299, 50],
      [249, 45],
      [329, 40],
    ] as const)
      await owner
        .update(priceHistory)
        .set({ validFrom: new Date(Date.now() - days * 86_400_000) })
        .where(and(eq(priceHistory.variantId, variant.id), eq(priceHistory.priceGross, price)));
    expect((await s.inTenant((tx) => lowestPrices(tx, [variant.id]))).get(variant.id)).toBe(329);

    // Die App darf den Verlauf nicht ändern oder löschen
    await expect(
      s.inTenant((tx) => tx.update(priceHistory).set({ priceGross: 1 })),
    ).rejects.toThrow();
    await expect(s.inTenant((tx) => tx.delete(priceHistory))).rejects.toThrow();

    // Inhalt nur vollständig und mit bekannter Einheit
    await expect(
      s.inTenant((tx) =>
        tx
          .update(variants)
          .set({ contentUnit: "stk" as never })
          .where(eq(variants.id, variant.id)),
      ),
    ).rejects.toThrow();
    await expect(
      s.inTenant((tx) =>
        tx
          .update(products)
          .set({ expiryType: "egal" as never })
          .where(eq(products.id, id)),
      ),
    ).rejects.toThrow();
  });

  it("Verlauf anderer Firmen bleibt unsichtbar", async () => {
    const a = await setup();
    const b = await setup();
    await a.inTenant((tx) => saveProduct(tx, a.tenant, kekse(`A-${run}`, 199)));
    expect(await a.inTenant((tx) => tx.select().from(priceHistory))).toHaveLength(1);
    expect(await b.inTenant((tx) => tx.select().from(priceHistory))).toHaveLength(0);
  });
});
