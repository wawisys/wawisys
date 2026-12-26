import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant, type Tx } from "./client.js";
import { lastDays, netFromGross } from "./margin-rules.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { marginReport, stockValueReport } from "./queries/margin.js";
import { getOrder, markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import {
  createPurchaseOrder,
  getPurchaseOrder,
  getSupplier,
  markPurchaseSent,
  PurchaseError,
  receivePurchaseOrder,
  saveSupplier,
  saveSupplierItem,
} from "./queries/purchasing.js";
import { createReturn } from "./queries/returns.js";
import { saveSet } from "./queries/sets.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  orderItems,
  shops,
  stockMovements,
  supplierItems,
  supplierPriceHistory,
  tenants,
  user,
} from "./schema/index.js";

/* Einkauf ausbauen: EK je Bestellposition, Marge, Lagerwert zum Stichtag, Versand an Lieferanten. */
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
const buyer = `marge-${run}@example.com`;
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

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

/** Firma mit Grillzange (19 %, 10 €, EK 4 € beim Hauptlieferanten) und Kohle (ohne EK) */
async function setup() {
  const userId = randomUUID();
  const label = `mg-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(app, tenant, fn);
  return inTenant(async (tx) => {
    const [shop] = await tx.select().from(shops);
    const product = async (title: string, priceGross: number) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${title.toUpperCase()}-${label}-${run}`,
            ean: null,
            priceGross,
            taxRate: 19,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      return { id, variant };
    };
    const zange = await product("Zange", 1000);
    const kohle = await product("Kohle", 500);
    await bookStock(tx, tenant, { variantId: zange.variant, quantity: 20, reason: "receipt" });
    await bookStock(tx, tenant, { variantId: kohle.variant, quantity: 20, reason: "receipt" });
    const supplierId = await saveSupplier(tx, tenant, {
      name: "Grillgroßhandel",
      contactName: "",
      email: "bestellung@grill.example",
      phone: "",
      customerNumber: "",
      street: "Werkstr. 5",
      postalCode: "20095",
      city: "Hamburg",
      country: "de",
      leadTimeDays: 5,
      notes: "",
      active: true,
    });
    await saveSupplierItem(tx, tenant, {
      supplierId,
      variantId: zange.variant,
      supplierSku: "GZ-1",
      purchasePrice: 400,
      minQuantity: 1,
      preferred: true,
    });
    return { tenant, inTenant, shopId: shop!.id, zange, kohle, supplierId, userId };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Bestellung aufgeben und bezahlen; `test` = Testbestellung */
async function paidOrder(s: Setup, lines: [string, number][], options: { test?: boolean } = {}) {
  const placed = await s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    for (const [variant, quantity] of lines)
      await addToCart(tx, s.tenant, cartId, variant, quantity);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email: buyer,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: options.test ?? false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: buyer,
    });
  });
  await s.inTenant((tx) => markOrderPaid(tx, s.tenant, placed.id));
  return (await s.inTenant((tx) => getOrder(tx, placed.id)))!;
}

const unitCost = (s: Setup, variant: string | null, selection: unknown = null) =>
  s.inTenant(async (tx) => {
    const [row] = await tx.execute<{ cost: number | null }>(
      sql`select order_item_unit_cost(${variant}::uuid, ${selection === null ? null : JSON.stringify(selection)}::jsonb) as cost`,
    );
    return row?.cost ?? null;
  });

describe("Einkaufspreis je Bestellposition", () => {
  it("merkt sich den EK des Hauptlieferanten beim Kauf; spätere Änderungen wirken nicht zurück", async () => {
    const s = await setup();
    const order = await paidOrder(s, [
      [s.zange.variant, 2],
      [s.kohle.variant, 1],
    ]);
    const items = await owner.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const zange = items.find((i) => i.variantId === s.zange.variant)!;
    const kohle = items.find((i) => i.variantId === s.kohle.variant)!;
    expect(zange.unitCost).toBe(400);
    expect(zange.costEstimated).toBe(false);
    expect(kohle.unitCost).toBeNull();

    await s.inTenant((tx) =>
      saveSupplierItem(tx, s.tenant, {
        supplierId: s.supplierId,
        variantId: s.zange.variant,
        supplierSku: "GZ-1",
        purchasePrice: 550,
        minQuantity: 1,
        preferred: true,
      }),
    );
    const [after] = await owner.select().from(orderItems).where(eq(orderItems.id, zange.id));
    expect(after!.unitCost).toBe(400);
  });

  it("ohne Hauptlieferant: letzter Wareneingang, sonst günstigster Lieferant; Sets und Boxen summiert", async () => {
    const s = await setup();
    // Kohle: kein Hauptlieferant, zwei Lieferanten mit Preis → der günstigere
    const other = await s.inTenant((tx) =>
      saveSupplier(tx, s.tenant, {
        name: "Kohlenhof",
        contactName: "",
        email: null,
        phone: "",
        customerNumber: "",
        leadTimeDays: null,
        notes: "",
        active: true,
      }),
    );
    await s.inTenant(async (tx) => {
      await saveSupplierItem(tx, s.tenant, {
        supplierId: s.supplierId,
        variantId: s.kohle.variant,
        supplierSku: "",
        purchasePrice: 260,
        minQuantity: 1,
        preferred: false,
      });
      await saveSupplierItem(tx, s.tenant, {
        supplierId: other,
        variantId: s.kohle.variant,
        supplierSku: "",
        purchasePrice: 240,
        minQuantity: 1,
        preferred: false,
      });
    });
    // Der erste Lieferant wird automatisch Hauptlieferant – hier bewusst keiner
    expect(await unitCost(s, s.kohle.variant)).toBe(260);
    await owner.execute(
      sql`update supplier_items set preferred = false where variant_id = ${s.kohle.variant}`,
    );
    expect(await unitCost(s, s.kohle.variant)).toBe(240);

    // Wareneingang zum Preis 250 geht vor dem günstigsten Lieferanten
    await s.inTenant(async (tx) => {
      const { id } = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.kohle.variant, quantity: 4 }],
        userId: s.userId,
      });
      const detail = (await getPurchaseOrder(tx, id))!;
      await tx.execute(
        sql`update purchase_order_lines set price = 250 where id = ${detail.lines[0]!.id}`,
      );
      await markPurchaseSent(tx, id, "bestellung@grill.example");
      await receivePurchaseOrder(tx, s.tenant, id, {
        lines: [{ lineId: detail.lines[0]!.id, quantity: 4, batch: null }],
        warehouseId: null,
        userId: s.userId,
      });
    });
    expect(await unitCost(s, s.kohle.variant)).toBe(250);

    // Set aus 1 Zange und 2 Kohle = 400 + 2 × 250
    const set = await s.inTenant(async (tx) => {
      const id = await saveProduct(tx, s.tenant, {
        title: "Grillset",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `SET-${run}-${s.tenant.slice(0, 4)}`,
            ean: null,
            priceGross: 2500,
            taxRate: 19,
          },
        ],
      });
      await saveSet(tx, s.tenant, id, [
        { variantId: s.zange.variant, quantity: 1 },
        { variantId: s.kohle.variant, quantity: 2 },
      ]);
      return (await getProduct(tx, id))!.variants[0]!.id;
    });
    expect(await unitCost(s, set)).toBe(900);
    // Abo-Box: Inhalt je Box
    expect(
      await unitCost(s, null, [
        { variantId: s.zange.variant, quantity: 3, title: "Zange" },
        { variantId: s.kohle.variant, quantity: 1, title: "Kohle" },
      ]),
    ).toBe(1450);
  });

  it("ein Set mit einem Inhalt ohne EK hat keinen EK", async () => {
    const s = await setup();
    const set = await s.inTenant(async (tx) => {
      const id = await saveProduct(tx, s.tenant, {
        title: "Kohleset",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `KSET-${run}-${s.tenant.slice(0, 4)}`,
            ean: null,
            priceGross: 1500,
            taxRate: 19,
          },
        ],
      });
      await saveSet(tx, s.tenant, id, [
        { variantId: s.zange.variant, quantity: 1 },
        { variantId: s.kohle.variant, quantity: 1 },
      ]);
      return (await getProduct(tx, id))!.variants[0]!.id;
    });
    expect(await unitCost(s, set)).toBeNull();
  });

  it("fremde Varianten haben unter RLS keinen EK", async () => {
    const a = await setup();
    const b = await setup();
    expect(await unitCost(b, a.zange.variant)).toBeNull();
    expect(await unitCost(a, a.zange.variant)).toBe(400);
  });
});

describe("Marge", () => {
  it("Umsatz netto, Wareneinsatz und Rohertrag; Rücksendung und fehlender EK richtig verrechnet", async () => {
    const s = await setup();
    const order = await paidOrder(s, [
      [s.zange.variant, 2],
      [s.kohle.variant, 1],
    ]);
    // Testbestellung und unbezahlte Bestellung zählen nicht
    await paidOrder(s, [[s.zange.variant, 5]], { test: true });
    await s.inTenant(async (tx) => {
      const cartId = await createCart(tx, s.tenant, s.shopId);
      await addToCart(tx, s.tenant, cartId, s.zange.variant, 1);
      await placeOrder(tx, {
        tenantId: s.tenant,
        shopId: s.shopId,
        cartId,
        email: buyer,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
        allowSubscriptions: false,
        sessionEmail: buyer,
      });
    });

    const period = lastDays(today, 30);
    const zangeItem = order.items.find((i) => i.variantId === s.zange.variant)!;
    const kohleItem = order.items.find((i) => i.variantId === s.kohle.variant)!;
    const net = (i: typeof zangeItem) => i.lineTotal - i.discount - i.taxAmount;

    let report = await s.inTenant((tx) => marginReport(tx, period, { includeTest: false }));
    expect(report.totals.orders).toBe(1);
    expect(report.totals.revenue).toBe(net(zangeItem) + net(kohleItem));
    expect(report.totals.costedRevenue).toBe(net(zangeItem));
    expect(report.totals.cost).toBe(800);
    expect(report.totals.profit).toBe(net(zangeItem) - 800);
    expect(report.totals.estimated).toBe(false);
    expect(report.articles.map((a) => a.title)).toEqual(["Zange"]);
    expect(report.missing.map((a) => [a.title, a.missingQuantity])).toEqual([["Kohle", 1]]);
    // Mit Testbestellungen kommen 5 Zangen dazu
    const withTest = await s.inTenant((tx) => marginReport(tx, period, { includeTest: true }));
    expect(withTest.totals.cost).toBe(800 + 5 * 400);

    // Eine Zange zurück ins Lager: Umsatz und Wareneinsatz sinken
    await s.inTenant(async (tx) => {
      await shipOrder(tx, s.tenant, order.id, { carrier: "dhl", trackingNumber: null });
      await createReturn(tx, s.tenant, {
        orderId: order.id,
        reason: "withdrawal",
        lines: [{ orderItemId: zangeItem.id, quantity: 1, restock: true }],
        shipping: 0,
        userId: s.userId,
      });
    });
    report = await s.inTenant((tx) => marginReport(tx, period, { includeTest: false }));
    const zange = report.articles[0]!;
    expect(zange.quantity).toBe(1);
    expect(zange.costedRevenue).toBe(net(zangeItem) - netFromGross(1000, 19));
    expect(zange.cost).toBe(400);
    expect(report.totals.margin).toBeCloseTo((zange.profit / zange.costedRevenue) * 100, 1);

    // Der Zeitraum davor ist leer; ein Zeitraum ohne Verkäufe auch
    expect(report.previous.revenue).toBe(0);
    expect(report.change.revenue).toBeNull();
    const empty = await s.inTenant((tx) =>
      marginReport(tx, { from: "2020-01-01", to: "2020-01-31" }, { includeTest: true }),
    );
    expect(empty.totals.revenue).toBe(0);
    expect(empty.totals.margin).toBeNull();
  });

  it("andere Firmen sehen nichts", async () => {
    const a = await setup();
    const b = await setup();
    await paidOrder(a, [[a.zange.variant, 1]]);
    const report = await b.inTenant((tx) =>
      marginReport(tx, lastDays(today, 30), { includeTest: true }),
    );
    expect(report.totals.orders).toBe(0);
    expect(report.articles).toEqual([]);
  });
});

describe("Lagerwert zum Stichtag", () => {
  it("rechnet den Bestand aus dem Journal zurück und bewertet mit dem EK", async () => {
    const s = await setup();
    // Die Eingänge aus dem Setup auf den 30.12.2025 legen, danach 3 Zangen am 05.01.2026 raus
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date("2025-12-30T10:00:00Z") })
      .where(eq(stockMovements.tenantId, s.tenant));
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.zange.variant, quantity: -3, reason: "correction" }),
    );
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date("2026-01-05T10:00:00Z") })
      .where(sql`${stockMovements.tenantId} = ${s.tenant} and ${stockMovements.quantity} < 0`);

    const before = await s.inTenant((tx) => stockValueReport(tx, "2025-12-29"));
    expect(before.rows).toEqual([]);

    const yearEnd = await s.inTenant((tx) => stockValueReport(tx, "2025-12-31"));
    const zange = yearEnd.rows.find((r) => r.variantId === s.zange.variant)!;
    const kohle = yearEnd.rows.find((r) => r.variantId === s.kohle.variant)!;
    expect(zange.quantity).toBe(20);
    expect(zange.value).toBe(8000);
    expect(kohle.unitCost).toBeNull();
    expect(yearEnd.total).toBe(8000);
    expect(yearEnd.quantity).toBe(40);
    expect(yearEnd.missing).toBe(1);
    // Vor dem Beginn der Preishistorie (heute angelegt): frühester bekannter Preis, geschätzt
    expect(zange.estimated).toBe(true);
    expect(yearEnd.estimated).toBe(1);

    const later = await s.inTenant((tx) => stockValueReport(tx, "2026-01-05"));
    expect(later.rows.find((r) => r.variantId === s.zange.variant)!.quantity).toBe(17);

    // Andere Firma: leer
    const b = await setup();
    const other = await b.inTenant((tx) => stockValueReport(tx, "2025-12-31"));
    expect(other.rows).toEqual([]);
  });
});

describe("Lagerwert mit dem EK zum Stichtag", () => {
  /** Historie der Zange auf feste Tage legen (Reihenfolge der Änderungen bleibt) */
  const backdate = async (s: Setup, days: string[]) => {
    const rows = await owner
      .select({ id: supplierPriceHistory.id })
      .from(supplierPriceHistory)
      .where(eq(supplierPriceHistory.variantId, s.zange.variant))
      .orderBy(supplierPriceHistory.changedAt, supplierPriceHistory.id);
    expect(rows).toHaveLength(days.length);
    for (const [i, row] of rows.entries())
      await owner
        .update(supplierPriceHistory)
        .set({ changedAt: new Date(`${days[i]}T10:00:00Z`) })
        .where(eq(supplierPriceHistory.id, row.id));
  };
  const zangeAt = async (s: Setup, day: string) =>
    (await s.inTenant((tx) => stockValueReport(tx, day))).rows.find(
      (r) => r.variantId === s.zange.variant,
    )!;

  it("bewertet mit dem Preis, der am Stichtag galt; Historie nur anlegen", async () => {
    const s = await setup();
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date("2025-11-01T10:00:00Z") })
      .where(eq(stockMovements.tenantId, s.tenant));
    // EK 4 € (Setup) → 5 € → unverändert gespeichert (keine Zeile) → Hauptlieferant entfernt
    const save = (purchasePrice: number, preferred: boolean) =>
      s.inTenant((tx) =>
        saveSupplierItem(tx, s.tenant, {
          supplierId: s.supplierId,
          variantId: s.zange.variant,
          supplierSku: "GZ-1",
          purchasePrice,
          minQuantity: 1,
          preferred,
        }),
      );
    await save(500, true);
    await save(500, true);
    await s.inTenant((tx) =>
      tx
        .update(supplierItems)
        .set({ preferred: false })
        .where(eq(supplierItems.variantId, s.zange.variant)),
    );
    await backdate(s, ["2025-12-01", "2026-01-10", "2026-02-01"]);

    // Vor dem Beginn: kein Wareneingang mit Preis → frühester bekannter Preis, geschätzt
    expect(await zangeAt(s, "2025-11-15")).toMatchObject({ unitCost: 400, estimated: true });
    expect(await zangeAt(s, "2025-12-31")).toMatchObject({
      unitCost: 400,
      value: 8000,
      estimated: false,
    });
    expect(await zangeAt(s, "2026-01-10")).toMatchObject({ unitCost: 500, estimated: false });
    // Ohne Hauptlieferant: günstigster Lieferant
    expect(await zangeAt(s, "2026-02-01")).toMatchObject({ unitCost: 500, estimated: false });

    // Einkaufsdaten löschen: der Preis davor bleibt für alte Stichtage
    await s.inTenant((tx) =>
      tx.delete(supplierItems).where(eq(supplierItems.variantId, s.zange.variant)),
    );
    expect(await zangeAt(s, "2026-01-10")).toMatchObject({ unitCost: 500 });

    // Nachweis: nicht änderbar, nicht löschbar
    await expect(
      s.inTenant((tx) => tx.update(supplierPriceHistory).set({ purchasePrice: 1 })),
    ).rejects.toThrow();
    await expect(s.inTenant((tx) => tx.delete(supplierPriceHistory))).rejects.toThrow();
    // Andere Firma sieht keine Historie
    const b = await setup();
    const foreign = await b.inTenant((tx) =>
      tx
        .select()
        .from(supplierPriceHistory)
        .where(eq(supplierPriceHistory.variantId, s.zange.variant)),
    );
    expect(foreign).toEqual([]);
  });

  it("vor dem Beginn der Historie: Preis des letzten Wareneingangs davor, geschätzt", async () => {
    const s = await setup();
    // Wareneingang mit 3,50 € aus einer Bestellung vom 01.10.2025
    const order = await s.inTenant((tx) =>
      createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.zange.variant, quantity: 5 }],
      }),
    );
    await owner.execute(
      sql`update purchase_order_lines set price = 350, received = 5 where purchase_order_id = ${order.id}`,
    );
    await owner.execute(
      sql`update purchase_orders set status = 'done', ordered_at = '2025-10-01T10:00:00Z' where id = ${order.id}`,
    );
    await owner
      .update(stockMovements)
      .set({ createdAt: new Date("2025-11-01T10:00:00Z") })
      .where(eq(stockMovements.tenantId, s.tenant));
    await backdate(s, ["2025-12-01"]);
    expect(await zangeAt(s, "2025-11-15")).toMatchObject({ unitCost: 350, estimated: true });
    // Ab dem Beginn gilt wieder der Hauptlieferant
    expect(await zangeAt(s, "2025-12-02")).toMatchObject({ unitCost: 400, estimated: false });
  });
});

describe("Bestellung an den Lieferanten", () => {
  it("Anschrift gespeichert; Senden macht aus dem Entwurf eine Bestellung, abgeschlossene nicht", async () => {
    const s = await setup();
    const supplier = await s.inTenant((tx) => getSupplier(tx, s.supplierId));
    expect([supplier!.street, supplier!.postalCode, supplier!.city, supplier!.country]).toEqual([
      "Werkstr. 5",
      "20095",
      "Hamburg",
      "DE",
    ]);

    const id = await s.inTenant(async (tx) => {
      const { id } = await createPurchaseOrder(tx, s.tenant, {
        supplierId: s.supplierId,
        lines: [{ variantId: s.zange.variant, quantity: 10 }],
        userId: s.userId,
      });
      await markPurchaseSent(tx, id, "bestellung@grill.example");
      return id;
    });
    const sent = (await s.inTenant((tx) => getPurchaseOrder(tx, id)))!;
    expect(sent.order.status).toBe("ordered");
    expect(sent.order.sentTo).toBe("bestellung@grill.example");
    expect(sent.order.sentAt).not.toBeNull();
    // Liefertermin aus der Lieferzeit (5 Tage)
    expect(sent.order.expectedAt).not.toBeNull();

    // Erneut senden geht und bleibt „bestellt“
    await s.inTenant((tx) => markPurchaseSent(tx, id, "bestellung@grill.example"));
    expect((await s.inTenant((tx) => getPurchaseOrder(tx, id)))!.order.status).toBe("ordered");

    await s.inTenant((tx) =>
      receivePurchaseOrder(tx, s.tenant, id, {
        lines: [{ lineId: sent.lines[0]!.id, quantity: 10, batch: null }],
        warehouseId: null,
        userId: s.userId,
      }),
    );
    await expect(
      s.inTenant((tx) => markPurchaseSent(tx, id, "bestellung@grill.example")),
    ).rejects.toThrow(PurchaseError);
  });
});
