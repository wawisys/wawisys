import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  createPurchaseOrder,
  getCoverageDays,
  PurchaseError,
  reorderSuggestions,
  saveSupplier,
  saveSupplierItem,
  getReorderSettings,
  setCoverageDays,
  setSeasonal,
} from "./queries/purchasing.js";
import { bookStock } from "./queries/stock.js";
import { purchaseSettings, stockMovements, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/*
 * Bestellvorschlag aus Abverkauf und Abo-Prognose (Sprint K3): Espresso mit einem Abo
 * (2 Stück alle 4 Wochen) und 45 Einzelverkäufen in 90 Tagen, Lieferant mit 14 Tagen Lieferzeit.
 */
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
const world = worldFactory(app, run, created);
const DAY = 86_400_000;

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
  // 50 Stück Startbestand, 2 davon gehen ans Abo
  const w = await world({ stock: 50, quantity: 2 });
  const now = new Date();
  // Startbestand vor 100 Tagen, 45 Einzelverkäufe vor 30 Tagen → 0,5 am Tag
  await owner
    .update(stockMovements)
    .set({ createdAt: new Date(now.getTime() - 100 * DAY) })
    .where(and(eq(stockMovements.variantId, w.variant), eq(stockMovements.reason, "receipt")));
  await w.inTenant((tx) =>
    bookStock(tx, w.tenant, { variantId: w.variant, quantity: -45, reason: "sale" }),
  );
  await owner
    .update(stockMovements)
    .set({ createdAt: new Date(now.getTime() - 30 * DAY) })
    .where(
      and(
        eq(stockMovements.variantId, w.variant),
        eq(stockMovements.reason, "sale"),
        sql`${stockMovements.orderId} is null`,
      ),
    );
  const supplierId = await w.inTenant(async (tx) => {
    const id = await saveSupplier(tx, w.tenant, {
      name: "Rösterei Süd",
      contactName: "",
      email: null,
      phone: "",
      customerNumber: "",
      leadTimeDays: 14,
      notes: "",
      active: true,
    });
    await saveSupplierItem(tx, w.tenant, {
      supplierId: id,
      variantId: w.variant,
      supplierSku: "RS-1",
      purchasePrice: 700,
      minQuantity: 1,
      preferred: true,
    });
    return id;
  });
  return { ...w, now, supplierId };
}

describe("Bestellvorschlag aus Abverkauf und Abo", () => {
  it("rechnet Abverkauf ohne Abo-Verkäufe und die Abo-Lieferungen dazu", async () => {
    const s = await setup();
    expect(await s.stock()).toBe(3);
    expect(await s.inTenant((tx) => getCoverageDays(tx))).toBe(28);

    // 14 + 28 Tage: 0,5 × 42 = 21 aus dem Abverkauf, dazu die Abo-Lieferung in 4 Wochen (2)
    const [suggestion] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(suggestion).toMatchObject({
      variantId: s.variant,
      sold: 45,
      windowDays: 90,
      subscriptionNeed: 2,
      leadTimeDays: 14,
      demand: 23,
      quantity: 20,
      minStock: null,
      supplier: { id: s.supplierId, name: "Rösterei Süd" },
    });

    // 8 Wochen Reichweite: 0,5 × 70 = 35, zwei Abo-Lieferungen (4) → 39 − 3
    await s.inTenant((tx) => setCoverageDays(tx, s.tenant, 56));
    const [longer] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(longer).toMatchObject({ subscriptionNeed: 4, demand: 39, quantity: 36 });
    await expect(s.inTenant((tx) => setCoverageDays(tx, s.tenant, 30))).rejects.toBeInstanceOf(
      PurchaseError,
    );

    // Bestellt → kein Vorschlag mehr
    await s.inTenant((tx) =>
      createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.variant, quantity: 36 }],
        userId: null,
      }),
    );
    expect(await s.inTenant((tx) => reorderSuggestions(tx, s.now))).toEqual([]);
  });

  it("Einstellung je Firma, unsichtbar für andere", async () => {
    const a = await setup();
    const b = await setup();
    await a.inTenant((tx) => setCoverageDays(tx, a.tenant, 84));
    expect(await a.inTenant((tx) => getCoverageDays(tx))).toBe(84);
    expect(await b.inTenant((tx) => getCoverageDays(tx))).toBe(28);
    expect(await b.inTenant((tx) => tx.select().from(purchaseSettings))).toEqual([]);
  });
});

describe("Saison aus dem Vorjahr (K7)", () => {
  it("multipliziert den Abverkauf mit dem Verhältnis aus dem Vorjahr", async () => {
    const s = await setup();
    const at = async (quantity: number, reason: "receipt" | "sale", daysAgo: number) => {
      await s.inTenant((tx) => bookStock(tx, s.tenant, { variantId: s.variant, quantity, reason }));
      await owner
        .update(stockMovements)
        .set({ createdAt: new Date(s.now.getTime() - daysAgo * DAY) })
        .where(
          and(
            eq(stockMovements.variantId, s.variant),
            eq(stockMovements.quantity, quantity),
            eq(stockMovements.reason, reason),
          ),
        );
    };
    // Vor einem Jahr: 30 in den 90 Tagen davor (⅓ am Tag), 21 in den 42 Tagen danach (½ am Tag)
    await at(51, "receipt", 500);
    await at(-30, "sale", 365 + 45);
    await at(-21, "sale", 365 - 10);
    expect(await s.stock()).toBe(3);

    // 0,5 × 1,5 = 0,75 am Tag × 42 = 31,5, dazu das Abo (2) → 34 − 3
    const [season] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(season).toMatchObject({ sold: 45, seasonFactor: 1.5, demand: 34, quantity: 31 });

    // Schalter aus → wie in K3
    await s.inTenant((tx) => setSeasonal(tx, s.tenant, false));
    expect(await s.inTenant((tx) => getReorderSettings(tx))).toEqual({
      coverageDays: 28,
      seasonal: false,
    });
    const [plain] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(plain).toMatchObject({ seasonFactor: null, demand: 23, quantity: 20 });
  });

  it("ohne ein volles Vorjahr oder mit zu wenig Verkäufen kein Faktor", async () => {
    const s = await setup();
    expect(await s.inTenant((tx) => getReorderSettings(tx))).toEqual({
      coverageDays: 28,
      seasonal: true,
    });
    // Erste Buchung vor 100 Tagen → kein Vorjahr
    const [young] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(young).toMatchObject({ seasonFactor: null, demand: 23 });
    // Alt genug, aber nur 9 Verkäufe im Vergleichszeitraum
    await s.inTenant(async (tx) => {
      await bookStock(tx, s.tenant, { variantId: s.variant, quantity: 9, reason: "receipt" });
      await bookStock(tx, s.tenant, { variantId: s.variant, quantity: -9, reason: "sale" });
    });
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date(s.now.getTime() - (365 + 30) * DAY) })
      .where(and(eq(stockMovements.variantId, s.variant), eq(stockMovements.quantity, -9)));
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date(s.now.getTime() - 500 * DAY) })
      .where(and(eq(stockMovements.variantId, s.variant), eq(stockMovements.reason, "receipt")));
    const [few] = await s.inTenant((tx) => reorderSuggestions(tx, s.now));
    expect(few).toMatchObject({ seasonFactor: null, demand: 23 });
  });
});
