import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  addToCart,
  CartError,
  createCart,
  getCart,
  listShippingZones,
  setCartQuantity,
} from "./queries/cart.js";
import { getProduct, saveProduct, setProductActive } from "./queries/catalog.js";
import { addProductImage, updateProductImage } from "./queries/images.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { shops, tenants, user } from "./schema/index.js";

/* Warenkorb gegen wawisys_test, als App-Rolle. */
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
let shopId = "";
let productId = "";
let variantS = "";
let variantM = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("cart-a");
  other = await makeTenant("cart-b");
  await withTenant(app, tenant, async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    productId = await saveProduct(tx, tenant, {
      title: "Shirt",
      description: "",
      categoryId: null,
      active: true,
      options: [{ name: "Größe", values: ["S", "M"] }],
      variants: [
        { optionValues: { Größe: "S" }, sku: `S-${run}`, ean: null, priceGross: 2000, taxRate: 19 },
        { optionValues: { Größe: "M" }, sku: `M-${run}`, ean: null, priceGross: 2000, taxRate: 19 },
      ],
    });
    const p = (await getProduct(tx, productId))!;
    variantS = p.variants[0]!.id;
    variantM = p.variants[1]!.id;
    await bookStock(tx, tenant, { variantId: variantS, quantity: 3, reason: "receipt" });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Warenkorb", () => {
  it("neue Tenants haben eine Startzone", async () => {
    const zones = await withTenant(app, tenant, (tx) => listShippingZones(tx));
    expect(zones.map((z) => [z.countries, z.price, z.freeFrom])).toEqual([[["DE"], 490, 5000]]);
  });

  it("legt in den Korb, begrenzt auf den Bestand", async () => {
    const cartId = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopId));
    expect(
      await withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variantS, 2)),
    ).toEqual({ quantity: 2, clamped: false });
    expect(
      await withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variantS, 5)),
    ).toEqual({ quantity: 3, clamped: true });
    await expect(
      withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variantM, 1)),
    ).rejects.toMatchObject({ code: "sold_out" });
    const cart = (await withTenant(app, tenant, (tx) => getCart(tx, cartId, shopId)))!;
    expect(cart.lines.map((l) => [l.sku, l.quantity, l.stock, l.label])).toEqual([
      [`S-${run}`, 3, 3, "S"],
    ]);

    expect(await withTenant(app, tenant, (tx) => setCartQuantity(tx, cartId, variantS, 10))).toBe(
      3,
    );
    expect(await withTenant(app, tenant, (tx) => setCartQuantity(tx, cartId, variantS, 0))).toBe(0);
    expect((await withTenant(app, tenant, (tx) => getCart(tx, cartId, shopId)))!.lines).toEqual([]);
  });

  it("inaktive Artikel lassen sich nicht hinzufügen", async () => {
    const cartId = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopId));
    await withTenant(app, tenant, (tx) => setProductActive(tx, productId, false));
    await expect(
      withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variantS, 1)),
    ).rejects.toBeInstanceOf(CartError);
    await withTenant(app, tenant, (tx) => setProductActive(tx, productId, true));
  });

  it("fremde Shops und Tenants sehen den Korb nicht", async () => {
    const cartId = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopId));
    expect(await withTenant(app, tenant, (tx) => getCart(tx, cartId, randomUUID()))).toBeNull();
    expect(await withTenant(app, other, (tx) => getCart(tx, cartId, shopId))).toBeNull();
    await expect(
      withTenant(app, other, (tx) => addToCart(tx, other, cartId, variantS, 1)),
    ).rejects.toThrow();
  });

  it("zeigt das Bild der Variante, sonst ein allgemeines – nie das einer anderen Variante", async () => {
    await withTenant(app, tenant, async (tx) => {
      const img = (name: string) => ({
        productId,
        basePath: `x/${name}`,
        widths: [320],
        width: 1,
        height: 1,
      });
      await addProductImage(tx, tenant, img("allgemein"));
      const forM = await addProductImage(tx, tenant, img("nur-m"));
      await updateProductImage(tx, forM.id, { variantId: variantM });
      // Bild von M liegt vorne
      await tx.execute(sql`update product_images set position = -1 where id = ${forM.id}`);
    });
    const cartId = await withTenant(app, tenant, (tx) => createCart(tx, tenant, shopId));
    await withTenant(app, tenant, (tx) => addToCart(tx, tenant, cartId, variantS, 1));
    const cart = (await withTenant(app, tenant, (tx) => getCart(tx, cartId, shopId)))!;
    expect(cart.lines[0]?.image?.basePath).toBe("x/allgemein");
  });
});
