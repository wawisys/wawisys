import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  bookStock,
  countLowStock,
  findVariantsByCode,
  listMovements,
  listStockOverview,
  NegativeStockError,
  setMinStock,
  stockForVariants,
} from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { stockLevels, stockMovements, tenants, user } from "./schema/index.js";

/* Lagerjournal gegen wawisys_test, als App-Rolle. */
const OWNER_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test";
const APP_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test";

const owner = createDb(OWNER_URL, { max: 1 });
const app = createDb(APP_URL, { max: 8 });
const run = randomUUID().slice(0, 8);
let tenantA = "";
let tenantB = "";
let userA = "";
let variantA = "";
let variantB = "";

async function makeTenant(label: string): Promise<{ tenantId: string; userId: string }> {
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenantId = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  return { tenantId, userId };
}

async function makeVariant(
  tenantId: string,
  sku: string,
  ean: string | null = null,
): Promise<string> {
  return withTenant(app, tenantId, async (tx) => {
    const productId = await saveProduct(tx, tenantId, {
      title: `Artikel ${sku}`,
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku, ean, priceGross: 1000, taxRate: 19 }],
    });
    return (await getProduct(tx, productId))!.variants[0]!.id;
  });
}

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  const a = await makeTenant("lager-a");
  const b = await makeTenant("lager-b");
  tenantA = a.tenantId;
  userA = a.userId;
  tenantB = b.tenantId;
  variantA = await makeVariant(tenantA, `A-${run}`);
  variantB = await makeVariant(tenantB, `B-${run}`);
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

/** Meldung irgendwo in der Fehlerkette (drizzle verpackt Postgres-Fehler) */
const chainMatches = (pattern: RegExp) => (error: unknown) => {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if (pattern.test(String((e as { message?: unknown }).message))) return true;
  }
  return false;
};
const denied = chainMatches(/permission denied/);

const inA = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenantA, fn);

describe("Lagerjournal", () => {
  it("Eingang 10, Korrektur −2 → Bestand 8, Warnung am Mindestbestand", async () => {
    expect(
      await inA((tx) =>
        bookStock(tx, tenantA, {
          variantId: variantA,
          quantity: 10,
          reason: "receipt",
          userId: userA,
        }),
      ),
    ).toBe(10);
    expect(
      await inA((tx) =>
        bookStock(tx, tenantA, {
          variantId: variantA,
          quantity: -2,
          reason: "correction",
          note: "Inventur",
        }),
      ),
    ).toBe(8);
    expect((await inA((tx) => stockForVariants(tx, [variantA]))).get(variantA)).toBe(8);

    expect(await inA((tx) => countLowStock(tx))).toBe(0);
    await inA((tx) => setMinStock(tx, variantA, 8));
    expect(await inA((tx) => countLowStock(tx))).toBe(1);
    const low = await inA((tx) => listStockOverview(tx, { lowOnly: true }));
    expect(low.map((r) => [r.sku, r.onHand, r.low])).toEqual([[`A-${run}`, 8, true]]);

    const journal = await inA((tx) => listMovements(tx, variantA));
    expect(journal.map((m) => [m.reason, m.quantity, m.note])).toEqual([
      ["correction", -2, "Inventur"],
      ["receipt", 10, ""],
    ]);
    expect(journal[1]?.createdByName).toBe("lager-a");
  });

  it("verhindert negativen Bestand und lässt ihn unverändert", async () => {
    await expect(
      inA((tx) =>
        bookStock(tx, tenantA, { variantId: variantA, quantity: -9, reason: "shrinkage" }),
      ),
    ).rejects.toBeInstanceOf(NegativeStockError);
    expect((await inA((tx) => stockForVariants(tx, [variantA]))).get(variantA)).toBe(8);
  });

  it("Vorzeichen passt zum Grund", async () => {
    await expect(
      inA((tx) => bookStock(tx, tenantA, { variantId: variantA, quantity: -1, reason: "receipt" })),
    ).rejects.toThrow();
    await expect(
      inA((tx) =>
        bookStock(tx, tenantA, { variantId: variantA, quantity: 0, reason: "correction" }),
      ),
    ).rejects.toThrow();
  });

  it("parallele Verkäufe: nie mehr verkauft als da ist", async () => {
    const variant = await makeVariant(tenantA, `PAR-${run}`);
    await inA((tx) =>
      bookStock(tx, tenantA, { variantId: variant, quantity: 3, reason: "receipt" }),
    );
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        inA((tx) => bookStock(tx, tenantA, { variantId: variant, quantity: -1, reason: "sale" })),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(
      results
        .filter((r) => r.status === "rejected")
        .every((r) => (r as PromiseRejectedResult).reason instanceof NegativeStockError),
    ).toBe(true);
    expect((await inA((tx) => stockForVariants(tx, [variant]))).get(variant)).toBe(0);
  });

  it("Journal nur anhängen, Bestand nicht direkt setzbar", async () => {
    await expect(inA((tx) => tx.update(stockMovements).set({ quantity: 100 }))).rejects.toSatisfy(
      denied,
    );
    await expect(inA((tx) => tx.delete(stockMovements))).rejects.toSatisfy(denied);
    await expect(
      inA((tx) =>
        tx.update(stockLevels).set({ onHand: 999 }).where(eq(stockLevels.variantId, variantA)),
      ),
    ).rejects.toSatisfy(denied);
    await expect(
      inA((tx) =>
        tx.insert(stockLevels).values({ variantId: variantA, tenantId: tenantA, onHand: 5 }),
      ),
    ).rejects.toSatisfy(denied);
  });

  it("Tenants sind getrennt", async () => {
    await withTenant(app, tenantB, (tx) =>
      bookStock(tx, tenantB, { variantId: variantB, quantity: 4, reason: "receipt" }),
    );
    expect(await withTenant(app, tenantB, (tx) => listMovements(tx, variantA))).toEqual([]);
    expect(
      (await withTenant(app, tenantB, (tx) => stockForVariants(tx, [variantA]))).get(variantA),
    ).toBe(0);
    // Buchung auf eine fremde Variante scheitert am Fremdschlüssel (variant_id, tenant_id)
    await expect(
      withTenant(app, tenantB, (tx) =>
        bookStock(tx, tenantB, { variantId: variantA, quantity: 1, reason: "receipt" }),
      ),
    ).rejects.toThrow();
    const overviewA = await inA((tx) => listStockOverview(tx));
    expect(overviewA.some((r) => r.variantId === variantB)).toBe(false);
  });
});

describe("Scanner: Code → Variante", () => {
  it("findet SKU ohne Groß/Klein und EAN mit oder ohne führende Null – nur in der eigenen Firma", async () => {
    const ean = `4${String(Date.now()).slice(-11)}0`; // 13 Stellen
    const id = await makeVariant(tenantA, `Scan-${run}`, ean);
    const find = (tenant: string, code: string) =>
      withTenant(app, tenant, (tx) => findVariantsByCode(tx, code));
    expect((await find(tenantA, `scan-${run}`)).map((v) => v.variantId)).toEqual([id]);
    expect((await find(tenantA, ` ${ean} `)).map((v) => v.variantId)).toEqual([id]);
    expect((await find(tenantA, `0${ean}`)).map((v) => v.variantId)).toEqual([id]);
    expect(await find(tenantA, "gibt-es-nicht")).toEqual([]);
    expect(await find(tenantA, "")).toEqual([]);
    expect(await find(tenantB, ean)).toEqual([]);
  });
});
