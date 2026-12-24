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
  groupPriceRanges,
  listCustomerGroups,
  listGroupPrices,
  priceGroupOf,
  saveCustomerGroup,
  setCustomerGroup,
  setGroupPrice,
} from "./queries/customer-groups.js";
import { createCustomer, getCustomer } from "./queries/customers.js";
import { placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { customerGroups, shops, tenants, user } from "./schema/index.js";

/* B2B-Preise (Sprint C12): Kundengruppen mit Rabatt und festen Preisen. */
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
  const label = `gruppe-${created.length}`;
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

async function buy(s: Setup, sessionEmail: string | null) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.product.small.id, 2);
    await addToCart(tx, s.tenant, cartId, s.product.big.id, 1);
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

describe("Kundengruppen", () => {
  it("Rabatt und fester Preis gelten nur angemeldet, auch in der Bestellung", async () => {
    const s = await setup();
    const groupId = await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: " Händler ", percent: 10, showNet: true }),
    );
    await s.inTenant((tx) => setGroupPrice(tx, s.tenant, groupId, s.product.big.sku, 2500));
    await s.inTenant((tx) => setCustomerGroup(tx, s.customer.id, groupId));

    const group = await s.inTenant((tx) => priceGroupOf(tx, s.email.toUpperCase()));
    expect(group).toMatchObject({ id: groupId, name: "Händler", percent: 10, showNet: true });
    expect(group!.prices).toEqual({ [s.product.big.id]: 2500 });

    // Korb mit Gruppe: 2 × 900 (10 %) + 1 × 2500 (fest)
    const cart = await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, s.product.small.id, 2);
      await addToCart(tx, s.tenant, cartId, s.product.big.id, 1);
      return getCart(tx, cartId, s.shopId, null, group);
    });
    expect(cart!.lines.map((l) => l.priceGross).sort((x, y) => x - y)).toEqual([900, 2500]);

    // Ohne Anmeldung: Listenpreise
    const guest = await buy(s, null);
    expect(guest.subtotal).toBe(2 * 1000 + 3210);
    // Angemeldet: Gruppenpreise
    const member = await buy(s, s.email);
    expect(member.subtotal).toBe(2 * 900 + 2500);
    // Andere Adresse in der Kasse als angemeldet: keine Gruppenpreise
    const other = await buy(s, `jemand-${run}@example.com`);
    expect(other.subtotal).toBe(2 * 1000 + 3210);

    // Kacheln: netto (7 %), min/max über die Varianten
    const ranges = await s.inTenant((tx) =>
      groupPriceRanges(tx, { id: groupId, percent: 10, showNet: true }, [s.product.id]),
    );
    expect(ranges.get(s.product.id)).toEqual({ min: 841, max: 2336 });
    const gross = await s.inTenant((tx) =>
      groupPriceRanges(tx, { id: groupId, percent: 10, showNet: false }, [s.product.id]),
    );
    expect(gross.get(s.product.id)).toEqual({ min: 900, max: 2500 });

    const prices = await s.inTenant((tx) => listGroupPrices(tx, groupId));
    expect(prices).toHaveLength(1);
    expect(prices[0]).toMatchObject({ sku: s.product.big.sku, listPrice: 3210, priceGross: 2500 });
  });

  it("fester Preis über dem Listenpreis zählt nicht", async () => {
    const s = await setup();
    const groupId = await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: "Gastro", percent: 0, showNet: false }),
    );
    await s.inTenant((tx) => setGroupPrice(tx, s.tenant, groupId, s.product.small.sku, 1500));
    await s.inTenant((tx) => setCustomerGroup(tx, s.customer.id, groupId));
    const order = await buy(s, s.email);
    expect(order.subtotal).toBe(2 * 1000 + 3210);
  });

  it("Name eindeutig, Löschen löst die Kunden aus der Gruppe", async () => {
    const s = await setup();
    const id = await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: "Händler", percent: 5, showNet: false }),
    );
    await expect(
      s.inTenant((tx) =>
        saveCustomerGroup(tx, s.tenant, { name: "händler", percent: 0, showNet: false }),
      ),
    ).rejects.toThrow(CustomerGroupError);
    await expect(
      s.inTenant((tx) => setGroupPrice(tx, s.tenant, id, "GIBT-ES-NICHT", 100)),
    ).rejects.toThrow(/Keine Variante/);
    await expect(
      s.inTenant((tx) =>
        saveCustomerGroup(tx, s.tenant, { name: "Gastro", percent: 95, showNet: false }),
      ),
    ).rejects.toThrow(/zwischen 0 und 90/);
    // Umbenennen in den eigenen Namen geht
    await s.inTenant((tx) =>
      saveCustomerGroup(tx, s.tenant, { name: "Händler", percent: 8, showNet: true }, id),
    );
    await s.inTenant((tx) => setCustomerGroup(tx, s.customer.id, id));
    const [summary] = await s.inTenant((tx) => listCustomerGroups(tx));
    expect(summary).toMatchObject({ name: "Händler", percent: 8, customers: 1, prices: 0 });

    await s.inTenant((tx) => deleteCustomerGroup(tx, id));
    const customer = await s.inTenant((tx) => getCustomer(tx, s.customer.id));
    expect(customer!.customerGroupId).toBeNull();
    expect(await s.inTenant((tx) => priceGroupOf(tx, s.email))).toBeNull();
  });

  it("Gruppen anderer Firmen bleiben unsichtbar und unbenutzbar", async () => {
    const a = await setup();
    const b = await setup();
    const groupA = await a.inTenant((tx) =>
      saveCustomerGroup(tx, a.tenant, { name: "Händler", percent: 20, showNet: false }),
    );
    expect(await b.inTenant((tx) => tx.select().from(customerGroups))).toHaveLength(0);
    // Kunde von B kann keiner Gruppe von A zugeordnet werden (gleicher Tenant per Fremdschlüssel)
    await expect(b.inTenant((tx) => setCustomerGroup(tx, b.customer.id, groupA))).rejects.toThrow();
  });
});
