import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  claimJob,
  createDb,
  createJob,
  createTenant,
  finishJob,
  getJob,
  getProduct,
  listMovements,
  listProducts,
  queueJob,
  runMigrations,
  schema,
  sql,
  stockForVariants,
  withTenant,
} from "@wawisys/db";
import { applyGroup, ImportGroupError } from "./apply.js";
import { buildGroups } from "./build.js";
import { suggestMapping } from "./fields.js";

/* Import und Job-Warteschlange gegen wawisys_test, als App-Rolle. */
const OWNER_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test";
const APP_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test";

const owner = createDb(OWNER_URL, { max: 1 });
const app = createDb(APP_URL, { max: 4 });
const run = randomUUID().slice(0, 8);
let tenantA = "";
let tenantB = "";

async function makeTenant(label: string): Promise<string> {
  const id = randomUUID();
  await app.insert(schema.user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

beforeAll(async () => {
  await runMigrations(owner);
  tenantA = await makeTenant("imp-a");
  tenantB = await makeTenant("imp-b");
});

afterAll(async () => {
  await owner.delete(schema.tenants).where(sql`${schema.tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(schema.user).where(sql`${schema.user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const headers = ["Artikelname", "Artikelnummer", "Größe", "Preis", "Bestand", "Kategorie"];
const mapping = suggestMapping(headers);

async function importRows(tenantId: string, rows: string[][]) {
  const built = buildGroups(headers, rows, mapping);
  expect(built.errors).toEqual([]);
  const outcomes: string[] = [];
  for (const group of built.groups) {
    outcomes.push(
      await withTenant(app, tenantId, (tx) =>
        applyGroup(tx, group, {
          tenantId,
          smallBusiness: false,
          userId: null,
          filename: "test.csv",
        }),
      ).then((r) => r.outcome),
    );
  }
  return outcomes;
}

describe("Import", () => {
  const sku = (s: string) => `${s}-${run}`;

  it("legt Artikel mit Varianten, Kategorie und Bestand an", async () => {
    const outcomes = await importRows(tenantA, [
      ["Shirt", sku("SH-S"), "S", "19,90", "5", "Oberteile"],
      ["Shirt", sku("SH-M"), "M", "19,90", "3", "Oberteile"],
    ]);
    expect(outcomes).toEqual(["created"]);
    const [item] = await withTenant(app, tenantA, (tx) => listProducts(tx, { q: "Shirt" }));
    expect(item).toMatchObject({
      title: "Shirt",
      variantCount: 2,
      categoryName: "Oberteile",
      minPrice: 1990,
    });
  });

  it("erneuter Import aktualisiert per SKU statt doppelt anzulegen", async () => {
    const outcomes = await importRows(tenantA, [
      ["Shirt", sku("SH-S"), "S", "21,90", "2", ""],
      ["Shirt", sku("SH-L"), "L", "21,90", "7", ""],
    ]);
    expect(outcomes).toEqual(["updated"]);
    const list = await withTenant(app, tenantA, (tx) => listProducts(tx, { q: "Shirt" }));
    expect(list).toHaveLength(1);
    const product = (await withTenant(app, tenantA, (tx) => getProduct(tx, list[0]!.id)))!;
    expect(product.options).toEqual([{ name: "Größe", values: ["S", "M", "L"] }]);
    expect(product.variants.map((v) => [v.sku, v.priceGross])).toEqual([
      [sku("SH-S"), 2190],
      [sku("SH-M"), 1990], // nicht in der Datei → unverändert
      [sku("SH-L"), 2190],
    ]);
    const stock = await withTenant(app, tenantA, (tx) =>
      stockForVariants(
        tx,
        product.variants.map((v) => v.id),
      ),
    );
    expect(product.variants.map((v) => stock.get(v.id))).toEqual([2, 3, 7]);
    // Bestand von 5 auf 2: als Korrektur −3 im Journal
    const journal = await withTenant(app, tenantA, (tx) =>
      listMovements(tx, product.variants[0]!.id),
    );
    expect(journal.map((m) => [m.reason, m.quantity, m.note])).toEqual([
      ["correction", -3, "Import test.csv"],
      ["correction", 5, "Import test.csv"],
    ]);
  });

  it("SKUs aus zwei verschiedenen Artikeln in einer Gruppe werden abgelehnt", async () => {
    await importRows(tenantA, [["Mütze", sku("MZ"), "", "9", "", ""]]);
    const built = buildGroups(
      headers,
      [
        ["Mix", sku("SH-S"), "S", "1", "", ""],
        ["Mix", sku("MZ"), "M", "1", "", ""],
      ],
      mapping,
    );
    await expect(
      withTenant(app, tenantA, (tx) =>
        applyGroup(tx, built.groups[0]!, {
          tenantId: tenantA,
          smallBusiness: false,
          userId: null,
          filename: "x",
        }),
      ),
    ).rejects.toBeInstanceOf(ImportGroupError);
  });

  it("gleiche SKUs in einem anderen Tenant sind unabhängig", async () => {
    expect(await importRows(tenantB, [["Shirt", sku("SH-S"), "S", "5", "1", ""]])).toEqual([
      "created",
    ]);
    const listB = await withTenant(app, tenantB, (tx) => listProducts(tx));
    expect(listB.map((p) => p.minPrice)).toEqual([500]);
  });
});

describe("Job-Warteschlange", () => {
  it("Entwurf → eingereiht → abgeholt → fertig; fremde Tenants sehen nichts", async () => {
    const job = await withTenant(app, tenantA, (tx) =>
      createJob(tx, tenantA, { type: `test-${run}`, payload: { datei: "a.csv" } }),
    );
    // Entwürfe werden nicht abgeholt
    expect(await claimJob(app, [`test-${run}`])).toBeNull();
    expect(
      await withTenant(app, tenantA, (tx) => queueJob(tx, job.id, { datei: "a.csv", ok: true })),
    ).toBe(true);
    expect(await withTenant(app, tenantA, (tx) => queueJob(tx, job.id, {}))).toBe(false); // nur einmal

    const [first, second] = await Promise.all([
      claimJob(app, [`test-${run}`]),
      claimJob(app, [`test-${run}`]),
    ]);
    const claimed = first ?? second;
    expect([first, second].filter(Boolean)).toHaveLength(1); // SKIP LOCKED: nur ein Worker bekommt ihn
    expect(claimed).toMatchObject({
      id: job.id,
      tenantId: tenantA,
      attempts: 1,
      payload: { ok: true },
    });

    expect(await withTenant(app, tenantB, (tx) => getJob(tx, job.id))).toBeNull();
    await withTenant(app, tenantA, (tx) =>
      finishJob(tx, job.id, { status: "done", result: { created: 1 } }),
    );
    expect(await withTenant(app, tenantA, (tx) => getJob(tx, job.id))).toMatchObject({
      status: "done",
      result: { created: 1 },
    });
  });
});
