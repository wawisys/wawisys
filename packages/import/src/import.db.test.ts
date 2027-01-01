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
  getSupplier,
  importSupplier,
  listMovements,
  listProducts,
  queueJob,
  runMigrations,
  schema,
  sql,
  setPriceTier,
  stockForVariants,
  supplierNamesByKey,
  tiersForProducts,
  withTenant,
} from "@wawisys/db";
import { applyGroup, ImportGroupError } from "./apply.js";
import { buildGroups } from "./build.js";
import { suggestMapping } from "./fields.js";
import { suggestSupplierMapping } from "./supplier-fields.js";
import { parseSupplierRows } from "./suppliers.js";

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

  it("Adresse im Shop: gilt beim Anlegen und Ändern, vergeben = Fehler", async () => {
    const heads = ["Titel", "SKU", "Preis", "Adresse im Shop"];
    const run1 = (rows: string[][]) => {
      const built = buildGroups(heads, rows, suggestMapping(heads));
      expect(built.errors).toEqual([]);
      return withTenant(app, tenantA, (tx) =>
        applyGroup(tx, built.groups[0]!, {
          tenantId: tenantA,
          smallBusiness: false,
          userId: null,
          filename: "test.csv",
        }),
      );
    };
    const slugOf = async (id: string) =>
      (await withTenant(app, tenantA, (tx) => getProduct(tx, id)))!.slug;
    const { productId } = await run1([["Klinge", sku("KL"), "9", "/produkt/klinge-sileno"]]);
    expect(await slugOf(productId)).toBe("klinge-sileno");
    await run1([["Klinge", sku("KL"), "9", ""]]);
    expect(await slugOf(productId)).toBe("klinge-sileno");
    await run1([["Klinge", sku("KL"), "9", "klinge-sileno-city"]]);
    expect(await slugOf(productId)).toBe("klinge-sileno-city");
    await expect(run1([["Andere", sku("KL2"), "9", "klinge-sileno-city"]])).rejects.toThrow(
      ImportGroupError,
    );
  });

  it("Staffelpreise (C16): ersetzt die Stufen für alle, leer = unverändert, „keine“ entfernt", async () => {
    const heads = ["Titel", "SKU", "Größe", "Preis", "Staffelpreise"];
    const run1 = (rows: string[][]) => {
      const built = buildGroups(heads, rows, suggestMapping(heads));
      expect(built.errors).toEqual([]);
      return withTenant(app, tenantA, (tx) =>
        applyGroup(tx, built.groups[0]!, {
          tenantId: tenantA,
          smallBusiness: false,
          userId: null,
          filename: "test.csv",
        }),
      );
    };
    const rows = (small: string, big: string) => [
      ["Espresso", sku("ES-S"), "S", "10", small],
      ["Espresso", sku("ES-L"), "L", "30", big],
    ];
    const { productId } = await run1(rows("10: 8,50; 50: 10 %", "10: 25"));
    const ids = (await withTenant(app, tenantA, (tx) => getProduct(tx, productId)))!.variants.map(
      (v) => v.id,
    );
    const tiers = async () =>
      (await withTenant(app, tenantA, (tx) => tiersForProducts(tx, [productId], null))).get(
        productId,
      ) ?? [];
    const first = [
      { minQuantity: 10, percent: 0, prices: { [ids[0]!]: 850, [ids[1]!]: 2500 } },
      { minQuantity: 50, percent: 10 },
    ];
    expect(await tiers()).toEqual(first);
    await run1(rows("", ""));
    expect(await tiers()).toEqual(first);
    // Nur die kleine Variante ist gefüllt: die große behält ihren festen Preis
    await run1(rows("20: 5 %", ""));
    expect(await tiers()).toEqual([
      { minQuantity: 10, percent: 0, prices: { [ids[1]!]: 2500 } },
      { minQuantity: 20, percent: 5 },
    ]);
    // Zu teuer: verständlicher Fehler, nichts geändert
    await expect(run1(rows("10: 12", ""))).rejects.toThrow(ImportGroupError);
    expect(await tiers()).toHaveLength(2);
    await run1(rows("keine", "keine"));
    expect(await tiers()).toEqual([]);
    await withTenant(app, tenantA, (tx) =>
      setPriceTier(tx, tenantA, productId, { groupId: null, minQuantity: 3, percent: 3 }),
    );
    expect(await tiers()).toEqual([{ minQuantity: 3, percent: 3 }]);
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

describe("Lieferanten-Spalten (K5)", () => {
  const head = [
    "Artikelname",
    "Artikelnummer",
    "Preis",
    "Lieferant",
    "EK netto",
    "Mindestmenge",
    "Hauptlieferant",
  ];
  const map = suggestMapping(head);
  const sku = (s: string) => `${s}-${run}`;
  const run1 = async (tenantId: string, rows: string[][]) => {
    const built = buildGroups(head, rows, map);
    expect(built.errors).toEqual([]);
    let created = 0;
    for (const group of built.groups)
      created += (
        await withTenant(app, tenantId, (tx) =>
          applyGroup(tx, group, {
            tenantId,
            smallBusiness: false,
            userId: null,
            filename: "x.csv",
          }),
        )
      ).suppliersCreated;
    return created;
  };
  const items = (tenantId: string) =>
    withTenant(app, tenantId, (tx) =>
      tx
        .select({
          supplier: schema.suppliers.name,
          sku: schema.variants.sku,
          price: schema.supplierItems.purchasePrice,
          min: schema.supplierItems.minQuantity,
          preferred: schema.supplierItems.preferred,
        })
        .from(schema.supplierItems)
        .innerJoin(
          schema.suppliers,
          sql`${schema.suppliers.id} = ${schema.supplierItems.supplierId}`,
        )
        .innerJoin(schema.variants, sql`${schema.variants.id} = ${schema.supplierItems.variantId}`)
        .orderBy(schema.variants.sku, schema.suppliers.name),
    );

  it("legt Lieferanten an, ordnet zu und überschreibt beim zweiten Import", async () => {
    const tenant = await makeTenant("imp-lief");
    expect(
      await run1(tenant, [
        ["Bohnen", sku("BO"), "9", "Röstwerk", "4,50", "6", ""],
        ["Filter", sku("FI"), "3", "röstwerk", "", "", ""],
      ]),
    ).toBe(1);
    expect(await items(tenant)).toEqual([
      { supplier: "Röstwerk", sku: sku("BO"), price: 450, min: 6, preferred: true },
      { supplier: "Röstwerk", sku: sku("FI"), price: null, min: 1, preferred: true },
    ]);
    // Zweiter Import: neuer EK, leere Mindestmenge bleibt; zweiter Lieferant als Hauptlieferant
    expect(
      await run1(tenant, [
        ["Bohnen", sku("BO"), "", "Röstwerk", "4,80", "", ""],
        ["Bohnen 2", sku("BO2"), "9", "Kaffeehandel", "4,20", "", "ja"],
      ]),
    ).toBe(1);
    const bohnen = await run1(tenant, [
      ["Bohnen", sku("BO"), "", "Kaffeehandel", "4,10", "", "ja"],
    ]);
    expect(bohnen).toBe(0);
    expect(await items(tenant)).toEqual([
      { supplier: "Kaffeehandel", sku: sku("BO"), price: 410, min: 1, preferred: true },
      { supplier: "Röstwerk", sku: sku("BO"), price: 480, min: 6, preferred: false },
      { supplier: "Kaffeehandel", sku: sku("BO2"), price: 420, min: 1, preferred: true },
      { supplier: "Röstwerk", sku: sku("FI"), price: null, min: 1, preferred: true },
    ]);
    // Die Preishistorie hält die Änderungen fest
    const [history] = await withTenant(app, tenant, (tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from supplier_price_history`),
    );
    expect(history!.n).toBeGreaterThanOrEqual(5);
    await owner.delete(schema.tenants).where(sql`${schema.tenants.id} = ${tenant}`);
  });
});

describe("Chargen (M4)", () => {
  const head = ["Artikelname", "Artikelnummer", "Preis", "Charge", "MHD", "Bestand"];
  const map = suggestMapping(head);
  const sku = (s: string) => `${s}-${run}`;
  const apply = async (tenantId: string, rows: string[][]) => {
    const built = buildGroups(head, rows, map);
    expect(built.errors).toEqual([]);
    for (const group of built.groups)
      await withTenant(app, tenantId, (tx) =>
        applyGroup(tx, group, { tenantId, smallBusiness: false, userId: null, filename: "x.csv" }),
      );
  };
  const batches = (tenantId: string) =>
    withTenant(app, tenantId, (tx) =>
      tx
        .select({
          number: schema.stockBatches.number,
          bestBefore: schema.stockBatches.bestBefore,
          onHand: schema.stockBatches.onHand,
        })
        .from(schema.stockBatches)
        .orderBy(schema.stockBatches.number),
    );

  it("bucht Chargen als Zielwert, schaltet die Chargenpflicht ein, lässt fehlende Chargen stehen", async () => {
    const tenant = await makeTenant("imp-charge");
    await apply(tenant, [
      ["Kaffee", sku("KA"), "9", "L1", "31.12.2027", "10"],
      ["Kaffee", sku("KA"), "", "L2", "30.06.2028", "5"],
    ]);
    expect(await batches(tenant)).toEqual([
      { number: "L1", bestBefore: "2027-12-31", onHand: 10 },
      { number: "L2", bestBefore: "2028-06-30", onHand: 5 },
    ]);
    const [product] = await withTenant(app, tenant, (tx) => listProducts(tx));
    const detail = await withTenant(app, tenant, (tx) => getProduct(tx, product!.id));
    expect(detail!.batchTracked).toBe(true);
    const variant = detail!.variants[0]!.id;
    expect(
      (await withTenant(app, tenant, (tx) => stockForVariants(tx, [variant]))).get(variant),
    ).toBe(15);

    // Zweiter Import: L1 auf 4, L3 neu; L2 steht nicht in der Datei und bleibt
    await apply(tenant, [
      ["Kaffee", sku("KA"), "", "L1", "31.12.2027", "4"],
      ["Kaffee", sku("KA"), "", "L3", "", "2"],
    ]);
    expect(await batches(tenant)).toEqual([
      { number: "L1", bestBefore: "2027-12-31", onHand: 4 },
      { number: "L2", bestBefore: "2028-06-30", onHand: 5 },
      { number: "L3", bestBefore: null, onHand: 2 },
    ]);

    // Gleiche Charge mit anderem MHD: der Artikel wird abgelehnt, nichts geändert
    const built = buildGroups(head, [["Kaffee", sku("KA"), "", "L1", "01.01.2028", "9"]], map);
    await expect(
      withTenant(app, tenant, (tx) =>
        applyGroup(tx, built.groups[0]!, {
          tenantId: tenant,
          smallBusiness: false,
          userId: null,
          filename: "x.csv",
        }),
      ),
    ).rejects.toThrow(ImportGroupError);
    expect((await batches(tenant))[0]).toEqual({
      number: "L1",
      bestBefore: "2027-12-31",
      onHand: 4,
    });
    await owner.delete(schema.tenants).where(sql`${schema.tenants.id} = ${tenant}`);
  });
});

describe("Lieferanten per Datei (K6)", () => {
  const head = ["Lieferant", "E-Mail", "Telefon", "Ort", "Lieferzeit", "Notizen", "Aktiv"];
  async function importFile(tenantId: string, rows: string[][]) {
    const { rows: good } = parseSupplierRows({ headers: head, rows }, suggestSupplierMapping(head));
    return withTenant(app, tenantId, async (tx) => {
      const out = [];
      for (const row of good) out.push(await importSupplier(tx, tenantId, row));
      return out;
    });
  }

  it("legt an und ergänzt vorhandene, leere Zellen lassen den alten Wert", async () => {
    const [first] = await importFile(tenantA, [
      ["Kaffee Nord", "nord@kaffee.test", "040 123", "Hamburg", "5", "Erste Notiz", ""],
    ]);
    expect(first!.created).toBe(true);
    const [second] = await importFile(tenantA, [["kaffee nord", "", "", "Bremen", "", "", "nein"]]);
    expect(second).toEqual({ id: first!.id, created: false });
    const supplier = await withTenant(app, tenantA, (tx) => getSupplier(tx, first!.id));
    expect(supplier).toMatchObject({
      name: "Kaffee Nord",
      email: "nord@kaffee.test",
      phone: "040 123",
      city: "Bremen",
      country: "DE",
      leadTimeDays: 5,
      notes: "Erste Notiz",
      active: false,
    });
    const names = await withTenant(app, tenantA, (tx) =>
      supplierNamesByKey(tx, ["KAFFEE NORD", "Unbekannt"]),
    );
    expect([...names]).toEqual([["kaffee nord", "Kaffee Nord"]]);
  });

  it("bleibt in der eigenen Firma", async () => {
    const names = await withTenant(app, tenantB, (tx) => supplierNamesByKey(tx, ["Kaffee Nord"]));
    expect(names.size).toBe(0);
    const [other] = await importFile(tenantB, [["Kaffee Nord", "", "", "", "", "", ""]]);
    expect(other!.created).toBe(true);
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
