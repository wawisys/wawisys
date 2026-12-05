import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  bookStock,
  defaultWarehouseId,
  listMovements,
  listStockOverview,
  NegativeStockError,
  stockForVariants,
  transferStock,
  warehouseStockFor,
} from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  deleteWarehouse,
  findWarehouse,
  listWarehouses,
  saveWarehouse,
  setDefaultWarehouse,
  WarehouseError,
  warehouseSummaries,
} from "./queries/warehouses.js";
import { tenants, user, warehouses, warehouseStock } from "./schema/index.js";

/* Mehrere Lager (Len, 02.11.): Verteilung beim Verkauf, Storno, Umbuchung, Shop-Lager. */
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
let variant = "";
let main = "";
let aussen = "";
let messe = "";

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const input = (name: string, sellable = true) => ({
  name,
  street: "",
  postalCode: "",
  city: "",
  country: "DE",
  sellable,
});
const perWarehouse = async () =>
  (await inTenant((tx) => warehouseStockFor(tx, [variant]))).get(variant)!;
const total = async () => (await inTenant((tx) => stockForVariants(tx, [variant]))).get(variant);

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "lag", email: `lag-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Lager",
    slug: `lag-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Anders",
    slug: `lag2-${run}`,
  });
  variant = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Salz",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `L-${run}`, ean: null, priceGross: 500, taxRate: 7 }],
    });
    return (await getProduct(tx, id))!.variants[0]!.id;
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Mehrere Lager", () => {
  it("legt das Hauptlager an und weitere Lager mit eindeutigem Namen", async () => {
    const list = await inTenant((tx) => listWarehouses(tx, tenant));
    expect(list.map((w) => [w.name, w.isDefault])).toEqual([["Hauptlager", true]]);
    main = list[0]!.id;
    aussen = await inTenant((tx) => saveWarehouse(tx, tenant, input("Außenlager")));
    messe = await inTenant((tx) => saveWarehouse(tx, tenant, input("Messe", false)));
    await expect(inTenant((tx) => saveWarehouse(tx, tenant, input("außenlager")))).rejects.toThrow(
      WarehouseError,
    );
    expect((await inTenant((tx) => findWarehouse(tx, "MESSE")))?.id).toBe(messe);
    // Die andere Firma sieht nichts davon
    expect(await withTenant(app, other, (tx) => findWarehouse(tx, aussen))).toBeNull();
  });

  it("Eingang je Lager; im Shop zählen nur Shop-Lager", async () => {
    await inTenant(async (tx) => {
      await bookStock(tx, tenant, { variantId: variant, quantity: 2, reason: "receipt" });
      await bookStock(tx, tenant, {
        variantId: variant,
        quantity: 5,
        reason: "receipt",
        warehouseId: aussen,
      });
      await bookStock(tx, tenant, {
        variantId: variant,
        quantity: 10,
        reason: "receipt",
        warehouseId: messe,
      });
    });
    expect(Object.fromEntries(await perWarehouse())).toEqual({
      [main]: 2,
      [aussen]: 5,
      [messe]: 10,
    });
    expect(await total()).toBe(7);
    const [row] = await inTenant((tx) => listStockOverview(tx, { warehouseId: messe }));
    expect(row).toMatchObject({ onHand: 7, byWarehouse: { [main]: 2, [aussen]: 5, [messe]: 10 } });
  });

  it("Verkauf verteilt sich über die Shop-Lager, Standard zuerst", async () => {
    await inTenant((tx) =>
      bookStock(tx, tenant, { variantId: variant, quantity: -4, reason: "sale" }),
    );
    // 2 aus dem Standard-Lager, 2 aus dem Außenlager, nichts aus der Messe (nicht im Shop)
    expect(Object.fromEntries(await perWarehouse())).toEqual({
      [main]: 0,
      [aussen]: 3,
      [messe]: 10,
    });
    expect(await total()).toBe(3);
    await expect(
      inTenant((tx) => bookStock(tx, tenant, { variantId: variant, quantity: -4, reason: "sale" })),
    ).rejects.toThrow(NegativeStockError);
    const journal = await inTenant((tx) => listMovements(tx, variant));
    expect(
      journal.filter((m) => m.reason === "sale").map((m) => [m.warehouseName, m.quantity]),
    ).toEqual(
      expect.arrayContaining([
        ["Hauptlager", -2],
        ["Außenlager", -2],
      ]),
    );
  });

  it("Umbuchen und Shop-Lager umschalten", async () => {
    const before = await total();
    await inTenant((tx) =>
      transferStock(tx, tenant, {
        variantId: variant,
        fromWarehouseId: messe,
        toWarehouseId: aussen,
        quantity: 4,
      }),
    );
    expect((await perWarehouse()).get(messe)).toBe(6);
    expect(await total()).toBe(before! + 4);
    await expect(
      inTenant((tx) =>
        transferStock(tx, tenant, {
          variantId: variant,
          fromWarehouseId: messe,
          toWarehouseId: aussen,
          quantity: 99,
        }),
      ),
    ).rejects.toThrow(NegativeStockError);
    // Messe zählt ab jetzt im Shop
    await inTenant((tx) => saveWarehouse(tx, tenant, input("Messe", true), messe));
    expect(await total()).toBe(before! + 4 + 6);
    await inTenant((tx) => saveWarehouse(tx, tenant, input("Messe", false), messe));
    expect(await total()).toBe(before! + 4);
  });

  it("Standard wechseln; löschen nur ohne Buchungen und nicht das Standard-Lager", async () => {
    await inTenant((tx) => setDefaultWarehouse(tx, aussen));
    expect(await inTenant((tx) => defaultWarehouseId(tx, tenant))).toBe(aussen);
    await expect(inTenant((tx) => deleteWarehouse(tx, aussen))).rejects.toThrow(/Standard/);
    await expect(inTenant((tx) => deleteWarehouse(tx, messe))).rejects.toThrow(/gebucht/);
    const leer = await inTenant((tx) => saveWarehouse(tx, tenant, input("Leer")));
    await inTenant((tx) => deleteWarehouse(tx, leer));
    const summaries = await inTenant((tx) => warehouseSummaries(tx));
    expect(summaries.get(messe)).toMatchObject({ units: 6, booked: true });
    expect(summaries.has(leer)).toBe(false);
  });

  it("App-Rolle darf den Bestand je Lager nicht direkt schreiben", async () => {
    await expect(
      inTenant((tx) =>
        tx.update(warehouseStock).set({ onHand: 999 }).where(eq(warehouseStock.variantId, variant)),
      ),
    ).rejects.toThrow();
    // Lager der anderen Firma bleiben unsichtbar
    const foreign = await withTenant(app, other, (tx) => tx.select().from(warehouses));
    expect(foreign.every((w) => w.tenantId === other)).toBe(true);
  });
});
