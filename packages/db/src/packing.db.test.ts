import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { setProductDelivery } from "./queries/boxes.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { cancelOrder, markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import { ordersToPack, packingOrders, packingSender, pickList } from "./queries/packing.js";
import { saveSet } from "./queries/sets.js";
import { bookStock, defaultWarehouseId, setStockBin } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { orders, shops, tenants, user } from "./schema/index.js";

/* Lieferschein und Packliste (Phase L). */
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

/** Firma mit Zange, Gewürz, Grillset (1 Zange + 2 Gewürz) und einem Download */
async function setup() {
  const userId = randomUUID();
  const label = `pack-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: `Grillhaus ${label}`,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return inTenant(async (tx) => {
    const product = async (title: string, sku: string) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku, ean: null, priceGross: 1000, taxRate: 19 }],
      });
      return { id, variant: (await getProduct(tx, id))!.variants[0]!.id };
    };
    const [shop] = await tx.select().from(shops);
    const zange = await product("Grillzange", `ZANGE-${run}`);
    const gewuerz = await product("Grillgewürz", `GEW-${run}`);
    const set = await product("Grillset", `SET-${run}`);
    const rezept = await product("Rezeptheft (PDF)", `PDF-${run}`);
    await setProductDelivery(tx, rezept.id, "none");
    await bookStock(tx, tenant, { variantId: zange.variant, quantity: 20, reason: "receipt" });
    await bookStock(tx, tenant, { variantId: gewuerz.variant, quantity: 20, reason: "receipt" });
    await saveSet(tx, tenant, set.id, [
      { variantId: zange.variant, quantity: 1 },
      { variantId: gewuerz.variant, quantity: 2 },
    ]);
    return { tenant, inTenant, shopId: shop!.id, zange, gewuerz, set, rezept };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function buy(s: Setup, lines: [string, number][]) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    for (const [variant, quantity] of lines)
      await addToCart(tx, s.tenant, cartId, variant, quantity);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: `kunde-${run}@example.com`,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
    });
  });
}

describe("Lieferschein und Packliste", () => {
  it("Positionen mit Versand, Sets mit Inhalt; die Packliste summiert über die Bestellungen", async () => {
    const s = await setup();
    const a = await buy(s, [
      [s.set.variant, 2],
      [s.zange.variant, 1],
      [s.rezept.variant, 1],
    ]);
    const b = await buy(s, [[s.gewuerz.variant, 3]]);
    // Lagerplatz (M1) nur für die Zange: sie steht in der Packliste vorn
    await s.inTenant(async (tx) =>
      setStockBin(tx, s.tenant, {
        variantId: s.zange.variant,
        warehouseId: await defaultWarehouseId(tx, s.tenant),
        bin: "  A-01 ",
      }),
    );
    const packing = await s.inTenant((tx) => packingOrders(tx, [b.id, a.id]));

    // Reihenfolge wie angefragt, der Download fehlt
    expect(packing.map((o) => o.number)).toEqual([b.number, a.number]);
    const first = packing[1]!;
    expect(first.lines.map((l) => [l.title, l.quantity])).toEqual([
      ["Grillset", 2],
      ["Grillzange", 1],
    ]);
    // Inhalt mal Menge, mit Artikelnummer
    expect(first.lines[0]!.contents).toEqual([
      {
        variantId: s.zange.variant,
        sku: `ZANGE-${run}`,
        title: "Grillzange",
        quantity: 2,
        bin: "A-01",
        batches: [],
      },
      {
        variantId: s.gewuerz.variant,
        sku: `GEW-${run}`,
        title: "Grillgewürz",
        quantity: 4,
        bin: null,
        batches: [],
      },
    ]);
    expect(first.lines[1]!.contents).toBeNull();

    expect(pickList(packing)).toEqual([
      {
        bin: "A-01",
        batches: [],
        sku: `ZANGE-${run}`,
        title: "Grillzange",
        quantity: 3,
        orders: [{ number: a.number, quantity: 3 }],
      },
      {
        bin: null,
        batches: [],
        sku: `GEW-${run}`,
        title: "Grillgewürz",
        quantity: 7,
        orders: [
          { number: b.number, quantity: 3 },
          { number: a.number, quantity: 4 },
        ],
      },
    ]);
  });

  it("zu packen sind nur bezahlte Bestellungen mit Versand; stornierte fallen weg", async () => {
    const s = await setup();
    const open = await buy(s, [[s.zange.variant, 1]]);
    const paid = await buy(s, [[s.zange.variant, 1]]);
    const shipped = await buy(s, [[s.zange.variant, 1]]);
    const mixed = await buy(s, [
      [s.zange.variant, 2],
      [s.rezept.variant, 1],
    ]);
    const download = await buy(s, [[s.rezept.variant, 1]]);
    const cancelled = await buy(s, [[s.zange.variant, 1]]);
    await s.inTenant(async (tx) => {
      for (const o of [paid, shipped, download, mixed]) await markOrderPaid(tx, s.tenant, o.id);
      await shipOrder(tx, s.tenant, shipped.id, { carrier: "dhl", trackingNumber: "00340434" });
      await cancelOrder(tx, s.tenant, cancelled.id);
    });
    await s.inTenant(async (tx) => {
      const list = await ordersToPack(tx);
      expect(list.map((o) => o.number)).toEqual([paid.number, mixed.number]);
      // Der Download zählt nicht mit
      expect(list.map((o) => o.items)).toEqual([1, 2]);
      // Einzelner Lieferschein: auch versendet (mit Sendung), nicht storniert, nicht ohne Versand
      const notes = await packingOrders(tx, [
        open.id,
        shipped.id,
        download.id,
        cancelled.id,
        randomUUID(),
      ]);
      expect(notes.map((o) => o.number)).toEqual([open.number, shipped.number]);
      expect(notes[1]).toMatchObject({ carrier: "dhl", trackingNumber: "00340434" });
      expect(notes[1]!.shippedAt).toBeInstanceOf(Date);
    });
  });

  it("Geschenk: der Gruß kommt mit; Absender aus dem Firmenprofil, sonst der Firmenname", async () => {
    const s = await setup();
    const order = await buy(s, [[s.zange.variant, 1]]);
    await owner
      .update(orders)
      .set({ giftInfo: { recipientEmail: null, message: "Alles Gute!", from: "Oma" } })
      .where(eq(orders.id, order.id));
    await s.inTenant(async (tx) => {
      const [note] = await packingOrders(tx, [order.id]);
      expect(note!.giftInfo).toMatchObject({ message: "Alles Gute!", from: "Oma" });
      const sender = await packingSender(tx, "Fallback");
      expect(sender.name).toBeTruthy();
    });
  });

  it("RLS: Bestellungen einer anderen Firma bleiben unsichtbar", async () => {
    const s = await setup();
    const other = await setup();
    const order = await buy(s, [[s.zange.variant, 1]]);
    await s.inTenant((tx) => markOrderPaid(tx, s.tenant, order.id));
    expect(await other.inTenant((tx) => packingOrders(tx, [order.id]))).toEqual([]);
    expect(await other.inTenant((tx) => ordersToPack(tx))).toEqual([]);
  });
});
