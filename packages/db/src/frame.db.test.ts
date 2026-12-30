import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { DEFAULT_FRAME, resolveFooter, resolveTopbar } from "./frame-rules.js";
import { runMigrations } from "./migrations.js";
import {
  getShopFrame,
  popularLinks,
  recordProductClick,
  recordSearch,
  saveShopFrame,
} from "./queries/frame.js";
import { saveProduct } from "./queries/catalog.js";
import { createTenant } from "./queries/tenants.js";
import { shopPopular, tenants, user } from "./schema/index.js";

/* Rahmen des Shops und beliebte Suchen (Q8) */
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

async function tenant(label: string) {
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const id = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(id);
  return id;
}

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  for (const id of created) await owner.delete(tenants).where(sql`${tenants.id} = ${id}`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Rahmen des Shops", () => {
  it("Standard ohne Eintrag; Top-Leiste und Fußzeile einzeln speichern; je Firma", async () => {
    const a = await tenant("rahmen-a");
    const b = await tenant("rahmen-b");
    expect(await withTenant(app, a, (tx) => getShopFrame(tx))).toEqual(DEFAULT_FRAME);
    const topbar = resolveTopbar({ enabled: true, items: [{ icon: "truck", text: "Versand" }] });
    const footer = resolveFooter({ title1: "Info" });
    await withTenant(app, a, (tx) => saveShopFrame(tx, a, { topbar }));
    await withTenant(app, a, (tx) => saveShopFrame(tx, a, { footer }));
    expect(await withTenant(app, a, (tx) => getShopFrame(tx))).toEqual({ topbar, footer });
    expect(await withTenant(app, b, (tx) => getShopFrame(tx))).toEqual(DEFAULT_FRAME);
  });
});

describe("Beliebte Suchen", () => {
  it("zählt nur Suchen mit Treffern, ab drei; Klicks führen zum Artikel; je Firma", async () => {
    const a = await tenant("beliebt-a");
    const b = await tenant("beliebt-b");
    const product = (title: string, sku: string) =>
      withTenant(app, a, (tx) =>
        saveProduct(tx, a, {
          title,
          description: "",
          categoryId: null,
          active: true,
          options: [],
          variants: [{ optionValues: {}, sku, ean: null, priceGross: 1000, taxRate: 19 }],
        }),
      );
    await product("Akku Automower 310", "akku-310");
    const filter = await product("Filter Roborock S8", "filter-s8");
    const search = (q: string) => withTenant(app, a, (tx) => recordSearch(tx, a, q));
    expect(await search("gibtsnicht")).toBe(false);
    expect(await search("max@example.org")).toBe(false);
    await search("Automower Akku");
    await search("automower  akku");
    const links = () => withTenant(app, a, (tx) => popularLinks(tx, 5));
    // Zwei Aufrufe reichen nicht
    expect(await links()).toEqual([]);
    await search("Automower Akku");
    for (let i = 0; i < 4; i++) await withTenant(app, a, (tx) => recordProductClick(tx, a, filter));
    expect(await links()).toEqual([
      { label: "Filter Roborock S8", href: "/produkt/filter-roborock-s8" },
      { label: "Automower Akku", href: "/suche?q=Automower%20Akku" },
    ]);
    expect(await withTenant(app, b, (tx) => popularLinks(tx, 5))).toEqual([]);

    // Älter als 60 Tage zählt nicht mehr und verschwindet beim nächsten Zählen
    await withTenant(app, a, (tx) => tx.update(shopPopular).set({ day: sql`current_date - 61` }));
    expect(await links()).toEqual([]);
    await search("Roborock");
    expect(await withTenant(app, a, (tx) => tx.select().from(shopPopular))).toHaveLength(1);
  });
});
