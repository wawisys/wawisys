import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { DEFAULT_PRICE_RULE } from "./price-rules.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  applyPriceSuggestions,
  deletePriceRule,
  getPriceRules,
  PriceError,
  priceSuggestions,
  recentPriceChanges,
  savePriceRule,
  undoPriceChange,
} from "./queries/price-suggestions.js";
import { saveSupplier, saveSupplierItem } from "./queries/purchasing.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  categories,
  priceChanges,
  priceHistory,
  priceRules,
  stockMovements,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/*
 * KI Automat Sprint 8 – Preisvorschläge: Ladenhüter senken, Renner erhöhen, ohne EK nichts,
 * Regel je Kategorie, Freigabe nur für aktuelle Vorschläge, Rückgängig mit einem Klick,
 * Mindestabstand aus dem Preisverlauf, Regeln und Änderungen je Firma getrennt.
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
  const userId = randomUUID();
  const label = `preise-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [tea] = await inTenant((tx) =>
    tx
      .insert(categories)
      .values({ tenantId: tenant, name: "Tee", slug: `tee-${run}` })
      .returning({ id: categories.id }),
  );
  const supplierId = await inTenant((tx) =>
    saveSupplier(tx, tenant, {
      name: "Teehaus",
      contactName: "",
      email: null,
      phone: "",
      customerNumber: "",
      leadTimeDays: 7,
      notes: "",
      active: true,
    }),
  );
  /** Artikel 4,99 € (7 %), Wareneingang vor 200 Tagen, Verkäufe vor 30 Tagen */
  const article = async (
    title: string,
    {
      receipt,
      sold,
      cost,
      categoryId = null,
    }: { receipt: number; sold: number; cost: number | null; categoryId?: string | null },
  ) => {
    const variant = await inTenant(async (tx) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId,
        active: true,
        options: [],
        variants: [
          { optionValues: {}, sku: `P-${title}-${run}`, ean: null, priceGross: 499, taxRate: 7 },
        ],
      });
      const v = (await getProduct(tx, id))!.variants[0]!.id;
      if (cost !== null)
        await saveSupplierItem(tx, tenant, {
          supplierId,
          variantId: v,
          supplierSku: "",
          purchasePrice: cost,
          minQuantity: 1,
          preferred: true,
        });
      await bookStock(tx, tenant, { variantId: v, quantity: receipt, reason: "receipt" });
      return v;
    });
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date(Date.now() - 200 * DAY) })
      .where(eq(stockMovements.variantId, variant));
    if (sold > 0) {
      await inTenant((tx) =>
        bookStock(tx, tenant, { variantId: variant, quantity: -sold, reason: "sale" }),
      );
      await owner
        .update(stockMovements)
        .set({ createdAt: new Date(Date.now() - 30 * DAY) })
        .where(and(eq(stockMovements.variantId, variant), eq(stockMovements.reason, "sale")));
    }
    return variant;
  };
  return { tenant, userId, inTenant, article, categoryId: tea!.id };
}

const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("Preisvorschläge (Sprint 8)", () => {
  it("senkt Ladenhüter, erhöht Renner, lässt Artikel ohne EK aus", async () => {
    const s = await setup();
    // 9 in 90 Tagen, 50 Stück → 500 Tage
    const slow = await s.article("Ladenhueter", { receipt: 59, sold: 9, cost: 200 });
    // 90 in 90 Tagen, 10 Stück → 10 Tage < 7 + 14
    const fast = await s.article("Renner", { receipt: 100, sold: 90, cost: 200 });
    await s.article("OhneEK", { receipt: 59, sold: 9, cost: null });

    const list = await s.inTenant((tx) => priceSuggestions(tx));
    expect(list.skipped).toEqual({ no_cost: 1, offer: 0, gap: 0 });
    const bySku = new Map(list.suggestions.map((x) => [x.variantId, x]));
    expect(bySku.get(slow)).toMatchObject({
      direction: "lower",
      priceGross: 499,
      newPrice: 469,
      lowest30: 499,
      why: "Bestand reicht 500 Tage",
    });
    expect(bySku.get(fast)).toMatchObject({ direction: "raise", newPrice: 529, lowest30: null });
    expect(plain(bySku.get(fast)!.steps[2]!)).toBe(
      "Reicht kürzer als 7 Tage Lieferzeit + 14 Tage bei 90 Verkäufen → erhöhen um 5 %: 5,24 € → gerundet 5,29 €",
    );
  });

  it("Regel je Kategorie: höhere Mindestmarge bremst die Senkung", async () => {
    const s = await setup();
    const tea = await s.article("Gruentee", {
      receipt: 59,
      sold: 9,
      cost: 200,
      categoryId: s.categoryId,
    });
    await s.inTenant((tx) =>
      savePriceRule(
        tx,
        s.tenant,
        s.categoryId,
        { ...DEFAULT_PRICE_RULE, minMarginPercent: 55 },
        s.userId,
      ),
    );
    const rules = await s.inTenant((tx) => getPriceRules(tx));
    expect(rules.standard).toEqual(DEFAULT_PRICE_RULE);
    expect(rules.categories).toMatchObject([{ name: "Tee", values: { minMarginPercent: 55 } }]);
    // 2,00 / 0,45 × 1,07 = 4,76 → 4,79
    const { suggestions } = await s.inTenant((tx) => priceSuggestions(tx));
    expect(suggestions.find((x) => x.variantId === tea)?.newPrice).toBe(479);
    await expect(
      s.inTenant((tx) =>
        savePriceRule(tx, s.tenant, null, { ...DEFAULT_PRICE_RULE, stepPercent: 15 }),
      ),
    ).rejects.toThrow(PriceError);
    await s.inTenant((tx) => deletePriceRule(tx, s.categoryId));
    const after = await s.inTenant((tx) => priceSuggestions(tx));
    expect(after.suggestions.find((x) => x.variantId === tea)?.newPrice).toBe(469);
  });

  it("Freigabe, Mindestabstand und Rückgängig", async () => {
    const s = await setup();
    const slow = await s.article("Ladenhueter", { receipt: 59, sold: 9, cost: 200 });
    const fast = await s.article("Renner", { receipt: 100, sold: 90, cost: 200 });

    // Veralteter Vorschlag wird abgelehnt
    await expect(
      s.inTenant((tx) =>
        applyPriceSuggestions(tx, s.tenant, [{ variantId: slow, newPrice: 459 }], {
          userId: s.userId,
        }),
      ),
    ).rejects.toThrow("Ein Vorschlag hat sich inzwischen geändert – bitte neu laden.");

    const count = await s.inTenant((tx) =>
      applyPriceSuggestions(
        tx,
        s.tenant,
        [
          { variantId: slow, newPrice: 469 },
          { variantId: fast, newPrice: 529 },
        ],
        { userId: s.userId },
      ),
    );
    expect(count).toBe(2);
    const price = async (id: string) =>
      (await s.inTenant((tx) => tx.select().from(variants).where(eq(variants.id, id))))[0]!
        .priceGross;
    expect(await price(slow)).toBe(469);
    expect(await price(fast)).toBe(529);
    const history = await s.inTenant((tx) =>
      tx.select().from(priceHistory).where(eq(priceHistory.variantId, slow)),
    );
    expect(history.map((h) => h.priceGross).sort()).toEqual([469, 499]);

    // Mindestabstand: 14 Tage keine neuen Vorschläge für diese Artikel
    const list = await s.inTenant((tx) => priceSuggestions(tx));
    expect(list.suggestions).toHaveLength(0);
    expect(list.skipped.gap).toBe(2);
    const later = await s.inTenant((tx) => priceSuggestions(tx, new Date(Date.now() + 15 * DAY)));
    expect(later.suggestions.map((x) => x.newPrice).sort()).toEqual([439, 559]);

    // Rückgängig
    const changes = await s.inTenant((tx) => recentPriceChanges(tx));
    expect(changes).toHaveLength(2);
    expect(changes.every((c) => c.undoable)).toBe(true);
    const slowChange = changes.find((c) => c.variantId === slow)!;
    await s.inTenant((tx) => undoPriceChange(tx, slowChange.id, { userId: s.userId }));
    expect(await price(slow)).toBe(499);
    await expect(s.inTenant((tx) => undoPriceChange(tx, slowChange.id))).rejects.toThrow(
      "Schon rückgängig gemacht.",
    );
    // Preis von Hand geändert → kein Rückgängig mehr
    const fastChange = changes.find((c) => c.variantId === fast)!;
    await s.inTenant((tx) =>
      tx.update(variants).set({ priceGross: 549 }).where(eq(variants.id, fast)),
    );
    expect(
      (await s.inTenant((tx) => recentPriceChanges(tx))).find((c) => c.id === fastChange.id)
        ?.undoable,
    ).toBe(false);
    await expect(s.inTenant((tx) => undoPriceChange(tx, fastChange.id))).rejects.toThrow(
      "Der Preis wurde seitdem geändert – bitte im Artikel anpassen.",
    );
    // Nach 30 Tagen nicht mehr
    await expect(
      s.inTenant((tx) =>
        undoPriceChange(tx, fastChange.id, { now: new Date(Date.now() + 31 * DAY) }),
      ),
    ).rejects.toThrow("Rückgängig geht nur 30 Tage lang.");
  });

  it("Regeln und Änderungen sind je Firma getrennt", async () => {
    const a = await setup();
    const b = await setup();
    const slow = await a.article("Ladenhueter", { receipt: 59, sold: 9, cost: 200 });
    await a.inTenant((tx) => savePriceRule(tx, a.tenant, null, DEFAULT_PRICE_RULE));
    await a.inTenant((tx) =>
      applyPriceSuggestions(tx, a.tenant, [{ variantId: slow, newPrice: 469 }]),
    );
    expect(await b.inTenant((tx) => tx.select().from(priceRules))).toHaveLength(0);
    expect(await b.inTenant((tx) => tx.select().from(priceChanges))).toHaveLength(0);
    await expect(
      b.inTenant((tx) =>
        tx.insert(priceRules).values({ tenantId: a.tenant, ...DEFAULT_PRICE_RULE }),
      ),
    ).rejects.toThrow();
  });
});
