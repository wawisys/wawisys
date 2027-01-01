import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  CustomerGroupError,
  deleteCustomerGroup,
  listFixedTiers,
  listPriceTiers,
  priceGroupOf,
  removeFixedTier,
  removePriceTier,
  saveCustomerGroup,
  setCustomerGroup,
  setGroupPrice,
  setFixedTier,
  setPriceTier,
  tierHints,
  tiersForProducts,
} from "./queries/customer-groups.js";
import { createCustomer } from "./queries/customers.js";
import { placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { productPriceTiers, shops, tenants, user } from "./schema/index.js";

/* Staffelpreise (Sprint C14): Mengenrabatt je Artikel, für alle oder eine Kundengruppe. */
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
const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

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
  const label = `staffel-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  const email = `einkauf-${label}-${run}@example.com`;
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
    for (const v of p.variants)
      await bookStock(tx, tenant, { variantId: v.id, quantity: 20, reason: "receipt" });
    return { id, small: p.variants[0]!, big: p.variants[1]! };
  });
  const customer = await inTenant((tx) =>
    createCustomer(tx, tenant, {
      email,
      firstName: "Erika",
      lastName: "Mustermann",
      company: "Café Erika",
      phone: null,
      billingAddress: null,
      shippingAddress: null,
      note: "",
    }),
  );
  return { tenant, inTenant, shopId: shop!.id, email, product, customer };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function buy(s: Setup, sessionEmail: string | null, small: number, big: number) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    if (small) await addToCart(tx, s.tenant, cartId, s.product.small.id, small);
    if (big) await addToCart(tx, s.tenant, cartId, s.product.big.id, big);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: s.email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail,
    });
  });
}

async function cartOf(
  s: Setup,
  small: number,
  big: number,
  group: Awaited<ReturnType<typeof priceGroupOf>> = null,
) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    if (small) await addToCart(tx, s.tenant, cartId, s.product.small.id, small);
    if (big) await addToCart(tx, s.tenant, cartId, s.product.big.id, big);
    const cart = await getCart(tx, cartId, s.shopId, null, group);
    const line = (id: string) => cart!.lines.find((l) => l.variantId === id)!;
    return { small: line(s.product.small.id), big: line(s.product.big.id) };
  });
}

describe("Staffelpreise", () => {
  it("alle Varianten zählen zusammen, auch Gäste, auch in der Bestellung", async () => {
    const s = await setup();
    await s.inTenant(async (tx) => {
      await setPriceTier(tx, s.tenant, s.product.id, { groupId: null, minQuantity: 5, percent: 5 });
      await setPriceTier(tx, s.tenant, s.product.id, {
        groupId: null,
        minQuantity: 10,
        percent: 10,
      });
    });

    // 2 + 2 = 4: noch keine Stufe, nächste ab 5
    const few = await cartOf(s, 2, 2);
    expect(few.small.priceGross).toBe(1000);
    expect(few.small.tier).toEqual({
      applied: null,
      next: { minQuantity: 5, percent: 5, price: 950, missing: 1 },
    });

    // 3 + 3 = 6: 5 % auf beide Varianten, nächste Stufe ab 10
    const six = await cartOf(s, 3, 3);
    expect(six.small.priceGross).toBe(950);
    expect(six.big.priceGross).toBe(3210 - 161);
    expect(six.big.tier).toEqual({
      applied: { percent: 5, price: 3049 },
      next: { minQuantity: 10, percent: 10, price: 2889, missing: 4 },
    });

    // Bestellung als Gast: 7 × 1000 und 3 × 3210 = 10 Stück → 10 %
    const order = await buy(s, null, 7, 3);
    expect(order.subtotal).toBe(7 * 900 + 3 * (3210 - 321));

    // Stufe ändern (gleiche Menge) und entfernen
    await s.inTenant((tx) =>
      setPriceTier(tx, s.tenant, s.product.id, { groupId: null, minQuantity: 5, percent: 7 }),
    );
    const rows = await s.inTenant((tx) => listPriceTiers(tx, s.product.id));
    expect(rows.map((r) => [r.minQuantity, r.percent, r.groupName])).toEqual([
      [5, 7, null],
      [10, 10, null],
    ]);
    await s.inTenant((tx) => removePriceTier(tx, s.product.id, rows[1]!.id));
    expect((await cartOf(s, 6, 6)).small.priceGross).toBe(930);
  });

  it("eigene Stufen der Gruppe ersetzen die für alle; bester Preis gewinnt", async () => {
    const s = await setup();
    const groupId = await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: "Händler", percent: 8, showNet: false }),
    );
    await s.inTenant(async (tx) => {
      await setCustomerGroup(tx, s.customer.id, groupId);
      await setGroupPrice(tx, s.tenant, groupId, s.product.big.sku, 2000);
      await setPriceTier(tx, s.tenant, s.product.id, {
        groupId: null,
        minQuantity: 2,
        percent: 20,
      });
      await setPriceTier(tx, s.tenant, s.product.id, { groupId, minQuantity: 10, percent: 15 });
    });
    const group = await s.inTenant((tx) => priceGroupOf(tx, s.email));
    const tiers = await s.inTenant((tx) => tiersForProducts(tx, [s.product.id], groupId));
    expect(tiers.get(s.product.id)).toEqual([{ minQuantity: 10, percent: 15 }]);
    const guestTiers = await s.inTenant((tx) => tiersForProducts(tx, [s.product.id], null));
    expect(guestTiers.get(s.product.id)).toEqual([{ minQuantity: 2, percent: 20 }]);

    // Gruppe, 4 Stück: Gruppenrabatt 8 % (die 20 % für alle gelten für sie nicht)
    const four = await cartOf(s, 2, 2, group);
    expect(four.small.priceGross).toBe(920);
    expect(four.big.priceGross).toBe(2000);
    expect(four.small.tier).toEqual({
      applied: null,
      next: { minQuantity: 10, percent: 15, price: 850, missing: 6 },
    });
    // Der feste Preis 2000 ist besser als 15 % von 3210 (2729) – dort kein Hinweis
    expect(four.big.tier).toEqual({ applied: null, next: null });

    // Gruppe, 10 Stück: 15 % auf die kleine Variante, fester Preis bleibt
    const ten = await cartOf(s, 8, 2, group);
    expect(ten.small.priceGross).toBe(850);
    expect(ten.small.tier).toEqual({ applied: { percent: 15, price: 850 }, next: null });
    expect(ten.big.priceGross).toBe(2000);
    expect(ten.big.tier).toEqual({ applied: null, next: null });

    // In der Bestellung angemeldet genauso
    const order = await buy(s, s.email, 8, 2);
    expect(order.subtotal).toBe(8 * 850 + 2 * 2000);

    // Gruppe löschen löscht ihre Stufen, die für alle bleiben
    await s.inTenant((tx) => deleteCustomerGroup(tx, groupId));
    const left = await s.inTenant((tx) => listPriceTiers(tx, s.product.id));
    expect(left.map((t) => t.groupId)).toEqual([null]);
  });

  it("prüft Eingaben und begrenzt die Zahl der Stufen", async () => {
    const s = await setup();
    const set = (minQuantity: number, percent: number) =>
      s.inTenant((tx) =>
        setPriceTier(tx, s.tenant, s.product.id, { groupId: null, minQuantity, percent }),
      );
    await expect(set(1, 5)).rejects.toThrow("Die Menge muss zwischen 2 und 9999 Stück liegen.");
    await expect(set(5, 0)).rejects.toThrow("Der Rabatt muss zwischen 1 und 90 % liegen.");
    await expect(set(5, 91)).rejects.toThrow(CustomerGroupError);
    for (let i = 0; i < 10; i++) await set(2 + i, 1 + i);
    await expect(set(50, 30)).rejects.toThrow("Höchstens 10 Stufen je Artikel und Gruppe.");
    // Bestehende Menge ändern geht weiter
    await set(2, 3);
    await expect(
      s.inTenant((tx) =>
        setPriceTier(tx, s.tenant, s.product.id, {
          groupId: randomUUID(),
          minQuantity: 5,
          percent: 5,
        }),
      ),
    ).rejects.toThrow("Gruppe nicht gefunden.");
  });

  it("ohne Stufen kein Hinweis; Stufen anderer Firmen bleiben unsichtbar", async () => {
    const s = await setup();
    const other = await setup();
    await s.inTenant((tx) =>
      setPriceTier(tx, s.tenant, s.product.id, { groupId: null, minQuantity: 2, percent: 10 }),
    );
    // Fremde Firma sieht nichts und kann den Artikel nicht verwenden
    const seen = await other.inTenant((tx) => tx.select().from(productPriceTiers));
    expect(seen).toEqual([]);
    await expect(
      other.inTenant((tx) =>
        setPriceTier(tx, other.tenant, s.product.id, {
          groupId: null,
          minQuantity: 2,
          percent: 10,
        }),
      ),
    ).rejects.toThrow("Artikel nicht gefunden.");
    expect(await other.inTenant((tx) => tiersForProducts(tx, [s.product.id], null))).toEqual(
      new Map(),
    );
    // Ohne Staffel: tier null
    expect((await cartOf(other, 3, 1)).small.tier).toBeNull();
  });

  it("feste Preise je Variante (C16): Korb, Bestellung, Gruppe, Hinweis auf der Kachel", async () => {
    const s = await setup();
    const fixed = (variantId: string, minQuantity: number, priceGross: number, groupId?: string) =>
      s.inTenant((tx) =>
        setFixedTier(tx, s.tenant, {
          variantId,
          minQuantity,
          priceGross,
          groupId: groupId ?? null,
        }),
      );
    await fixed(s.product.small.id, 5, 880);
    // 3 kleine + 2 große = 5 Stück; die große Variante hat keinen festen Preis
    const five = await cartOf(s, 3, 2);
    expect(five.small.priceGross).toBe(880);
    expect(five.small.tier).toEqual({ applied: { price: 880, percent: null }, next: null });
    expect(five.big.priceGross).toBe(3210);
    expect(five.big.tier).toEqual({ applied: null, next: null });
    expect((await buy(s, null, 5, 0)).subtotal).toBe(5 * 880);

    const hints = (group: Awaited<ReturnType<typeof priceGroupOf>> = null) =>
      s.inTenant((tx) => tierHints(tx, [s.product.id], group));
    expect(await hints()).toEqual(new Map([[s.product.id, 5]]));

    // Gruppe zahlt schon 850: die 880 helfen ihr nicht, also kein Hinweis
    const groupId = await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: "Gastro", percent: 15, showNet: false }),
    );
    await s.inTenant((tx) => setCustomerGroup(tx, s.customer.id, groupId));
    const group = await s.inTenant((tx) => priceGroupOf(tx, s.email));
    expect(await hints(group)).toEqual(new Map());
    // Eigene Stufe der Gruppe ersetzt die für alle
    await fixed(s.product.small.id, 12, 700, groupId);
    expect(await hints(group)).toEqual(new Map([[s.product.id, 12]]));
    const twelve = await cartOf(s, 12, 0, group);
    expect(twelve.small.priceGross).toBe(700);

    const rows = await s.inTenant((tx) => listFixedTiers(tx, s.product.id));
    expect(rows.map((r) => [r.groupName, r.minQuantity, r.priceGross])).toEqual([
      [null, 5, 880],
      ["Gastro", 12, 700],
    ]);
    await expect(fixed(s.product.small.id, 5, 1000)).rejects.toThrow("unter dem normalen Preis");
    await expect(fixed(randomUUID(), 5, 100)).rejects.toThrow("Variante nicht gefunden.");
    expect(await s.inTenant((tx) => removeFixedTier(tx, randomUUID(), rows[0]!.id))).toBe(false);
    expect(await s.inTenant((tx) => removeFixedTier(tx, s.product.id, rows[0]!.id))).toBe(true);

    // Fremde Firma sieht nichts und kann die Variante nicht verwenden
    const other = await setup();
    expect(await other.inTenant((tx) => listFixedTiers(tx, s.product.id))).toEqual([]);
    await expect(
      other.inTenant((tx) =>
        setFixedTier(tx, other.tenant, {
          variantId: s.product.small.id,
          groupId: null,
          minQuantity: 5,
          priceGross: 100,
        }),
      ),
    ).rejects.toThrow("Variante nicht gefunden.");
  });
});
