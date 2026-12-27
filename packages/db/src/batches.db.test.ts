import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, berlinToday } from "./batch-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  batchRecall,
  batchRecallMailContext,
  getBatch,
  listBatchRecalls,
  nextBestBefore,
  recallAudience,
  sendBatchRecall,
  setBatchBlocked,
  listBatches,
  listExpiringBatches,
  orderBatches,
  refreshBatchExpiry,
  setBatchBestBefore,
  unbatchedStock,
  writeOffBatch,
} from "./queries/batches.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { cancelOrder, placeOrder } from "./queries/orders.js";
import { packingOrders, pickList } from "./queries/packing.js";
import {
  BatchError,
  bookStock,
  defaultWarehouseId,
  NegativeStockError,
  stockForVariants,
  transferStock,
} from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { saveWarehouse } from "./queries/warehouses.js";
import {
  batchRecalls,
  jobs,
  orders,
  shops,
  stockBatches,
  stockMovements,
  tenants,
  user,
} from "./schema/index.js";

/* Chargen und MHD (Phase M2): Verteilung nach MHD, Rückverfolgung, Ablauf, Umbuchung, RLS. */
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
const today = berlinToday();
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
  const label = `charge-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  const variant = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Kaffee",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        { optionValues: {}, sku: `K-${run}-${label}`, ean: null, priceGross: 900, taxRate: 7 },
      ],
    });
    return (await getProduct(tx, id))!.variants[0]!.id;
  });
  const main = await inTenant((tx) => defaultWarehouseId(tx, tenant));
  return { tenant, inTenant, shopId: shop!.id, variant, main };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const receive = (
  s: Setup,
  quantity: number,
  batch?: { number: string; bestBefore: string | null },
) =>
  s.inTenant((tx) =>
    bookStock(tx, s.tenant, { variantId: s.variant, quantity, reason: "receipt", batch }),
  );

const shopStock = async (s: Setup) =>
  (await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant);

async function buy(s: Setup, quantity: number, email = `kunde-${run}@example.com`, test = false) {
  return s.inTenant(async (tx) => {
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, s.variant, quantity);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test,
      smallBusiness: false,
      allowSubscriptions: false,
    });
  });
}

const batchesNow = async (s: Setup) =>
  (await s.inTenant((tx) => listBatches(tx, s.variant, true))).map((b) => [b.number, b.onHand]);

describe("Chargen und MHD", () => {
  it("Verkauf nach MHD, Rückverfolgung, Storno zurück in die Charge", async () => {
    const s = await setup();
    await receive(s, 5, { number: "L2", bestBefore: addDays(today, 60) });
    await receive(s, 5, { number: " L1 ", bestBefore: addDays(today, 10) });
    await receive(s, 2); // ohne Charge (z. B. Altbestand)
    expect(await shopStock(s)).toBe(12);
    // Gleiche Nummer, anderes MHD: abgelehnt
    await expect(receive(s, 1, { number: "l1", bestBefore: addDays(today, 11) })).rejects.toThrow(
      BatchError,
    );
    // Gleiche Nummer, gleiches MHD: dieselbe Charge
    await receive(s, 1, { number: "l1", bestBefore: addDays(today, 10) });
    expect(await batchesNow(s)).toEqual([
      ["L1", 6],
      ["L2", 5],
    ]);

    const order = await buy(s, 8);
    // Früheste MHD zuerst: 6 aus L1, 2 aus L2; der Bestand ohne Charge bleibt
    expect(await batchesNow(s)).toEqual([
      ["L1", 0],
      ["L2", 3],
    ]);
    expect((await s.inTenant((tx) => unbatchedStock(tx, s.variant))).get(s.main)).toBe(2);
    const byOrder = await s.inTenant((tx) => orderBatches(tx, [order.id]));
    expect(byOrder.get(`${order.id}:${s.variant}`)).toEqual([
      { number: "L1", bestBefore: addDays(today, 10), quantity: 6 },
      { number: "L2", bestBefore: addDays(today, 60), quantity: 2 },
    ]);
    // Packliste nennt die Chargen
    const packing = await s.inTenant((tx) => packingOrders(tx, [order.id]));
    expect(pickList(packing)[0]!.batches.map((b) => [b.number, b.quantity])).toEqual([
      ["L1", 6],
      ["L2", 2],
    ]);

    // Rückruf: Wer hat L1 bekommen?
    const [l1] = (await s.inTenant((tx) => listBatches(tx, s.variant, true))).filter(
      (b) => b.number === "L1",
    );
    const recall = await s.inTenant((tx) => batchRecall(tx, l1!.id));
    expect(recall.map((r) => [r.number, r.quantity, r.shippingAddress.name])).toEqual([
      [order.number, 6, "Erika Mustermann"],
    ]);

    // Storno: zurück in dieselben Chargen; danach steht die Bestellung nicht mehr im Rückruf
    await s.inTenant((tx) => cancelOrder(tx, s.tenant, order.id));
    expect(await batchesNow(s)).toEqual([
      ["L1", 6],
      ["L2", 5],
    ]);
    expect(await s.inTenant((tx) => batchRecall(tx, l1!.id))).toEqual([]);
    expect(await shopStock(s)).toBe(13);
  });

  it("abgelaufene Chargen zählen nicht im Shop und werden nicht verkauft", async () => {
    const s = await setup();
    await receive(s, 3, { number: "ALT", bestBefore: addDays(today, -1) });
    await receive(s, 4, { number: "NEU", bestBefore: addDays(today, 90) });
    // Die abgelaufene Charge liegt im Lager, zählt aber nicht im Shop
    expect(await shopStock(s)).toBe(4);
    // Verkauf von 5: nur 4 verkäuflich – abgelehnt, die abgelaufene Charge bleibt unberührt
    await expect(
      s.inTenant((tx) =>
        bookStock(tx, s.tenant, { variantId: s.variant, quantity: -5, reason: "sale" }),
      ),
    ).rejects.toThrow(NegativeStockError);
    const order = await buy(s, 4);
    const byOrder = await s.inTenant((tx) => orderBatches(tx, [order.id]));
    expect(byOrder.get(`${order.id}:${s.variant}`)!.map((b) => b.number)).toEqual(["NEU"]);

    // Übersicht: abgelaufen bzw. bald ablaufend, mit Bestand
    const expiring = await s.inTenant((tx) => listExpiringBatches(tx));
    expect(expiring.map((b) => [b.number, b.onHand, b.counted])).toEqual([["ALT", 3, false]]);

    // MHD korrigiert (Tippfehler): zählt sofort wieder im Shop – und wieder zurück
    const alt = expiring[0]!;
    await s.inTenant((tx) => setBatchBestBefore(tx, alt.id, addDays(today, 5)));
    expect(await shopStock(s)).toBe(3);
    await s.inTenant((tx) => setBatchBestBefore(tx, alt.id, addDays(today, -2)));
    expect(await shopStock(s)).toBe(0);

    // Ausbuchen als Schwund – der Shop-Bestand bleibt (die Charge zählte dort nicht)
    expect(
      await s.inTenant((tx) => writeOffBatch(tx, s.tenant, alt.id, { note: "MHD abgelaufen" })),
    ).toBe(3);
    expect(await batchesNow(s)).toEqual([
      ["ALT", 0],
      ["NEU", 0],
    ]);
    expect(await shopStock(s)).toBe(0);
    expect(await s.inTenant((tx) => listExpiringBatches(tx))).toEqual([]);
  });

  it("Ablauf über Nacht: der Lauf nimmt die Charge aus dem Shop-Bestand", async () => {
    const s = await setup();
    await receive(s, 5, { number: "MORGEN", bestBefore: addDays(today, 1) });
    expect(await shopStock(s)).toBe(5);
    // Ein Tag später – nachgestellt, indem das MHD als Besitzer zurückgesetzt wird
    await owner
      .update(stockBatches)
      .set({ bestBefore: addDays(today, -1) })
      .where(eq(stockBatches.variantId, s.variant));
    expect(await shopStock(s)).toBe(5);
    expect(await refreshBatchExpiry(owner)).toBeGreaterThanOrEqual(1);
    expect(await shopStock(s)).toBe(0);
    // Zweiter Lauf ändert nichts mehr an dieser Charge
    await refreshBatchExpiry(owner);
    expect(await shopStock(s)).toBe(0);
  });

  it("Schwund nach MHD, Bestand ohne Charge nie aus einer Charge, Umbuchung mit Charge", async () => {
    const s = await setup();
    await receive(s, 2, { number: "A", bestBefore: addDays(today, 20) });
    await receive(s, 2, { number: "B", bestBefore: addDays(today, 40) });
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.variant, quantity: -3, reason: "shrinkage" }),
    );
    expect(await batchesNow(s)).toEqual([
      ["A", 0],
      ["B", 1],
    ]);
    // Direkt ins Journal ohne Charge: darf die Charge nicht anknabbern
    await expect(
      s.inTenant((tx) =>
        tx.insert(stockMovements).values({
          tenantId: s.tenant,
          variantId: s.variant,
          warehouseId: s.main,
          quantity: -1,
          reason: "shrinkage",
        }),
      ),
    ).rejects.toThrow();
    // Bestand der Charge setzt nur der Trigger
    await expect(
      s.inTenant((tx) =>
        tx.update(stockBatches).set({ onHand: 99 }).where(eq(stockBatches.variantId, s.variant)),
      ),
    ).rejects.toThrow();

    const other = await s.inTenant((tx) =>
      saveWarehouse(tx, s.tenant, {
        name: "Außenlager",
        street: "",
        postalCode: "",
        city: "",
        country: "DE",
        sellable: true,
      }),
    );
    await s.inTenant((tx) =>
      transferStock(tx, s.tenant, {
        variantId: s.variant,
        fromWarehouseId: s.main,
        toWarehouseId: other,
        quantity: 1,
      }),
    );
    const moved = await s.inTenant((tx) => listBatches(tx, s.variant));
    expect(moved.map((b) => [b.warehouseName, b.number, b.bestBefore, b.onHand])).toEqual([
      ["Außenlager", "B", addDays(today, 40), 1],
    ]);
    await expect(
      s.inTenant((tx) =>
        transferStock(tx, s.tenant, {
          variantId: s.variant,
          fromWarehouseId: s.main,
          toWarehouseId: other,
          quantity: 1,
        }),
      ),
    ).rejects.toThrow(NegativeStockError);
    expect(await shopStock(s)).toBe(1);
  });

  it("Chargen anderer Firmen bleiben unsichtbar", async () => {
    const a = await setup();
    const b = await setup();
    await receive(a, 1, { number: "GEHEIM", bestBefore: null });
    const [batch] = await a.inTenant((tx) => listBatches(tx, a.variant));
    expect(await b.inTenant((tx) => getBatch(tx, batch!.id))).toBeNull();
    expect(await b.inTenant((tx) => tx.select().from(stockBatches))).toHaveLength(0);
    expect(await b.inTenant((tx) => batchRecall(tx, batch!.id))).toEqual([]);
  });

  it("Rückruf: Charge gesperrt, je Adresse eine Mail, Marktplatz nur gelistet", async () => {
    const s = await setup();
    await receive(s, 10, { number: "R1", bestBefore: addDays(today, 30) });
    await receive(s, 10, { number: "R2", bestBefore: addDays(today, 90) });
    const [r1] = (await s.inTenant((tx) => listBatches(tx, s.variant))).filter(
      (b) => b.number === "R1",
    );
    // MHD im Shop: die Charge, die als Nächstes verkauft wird
    expect((await s.inTenant((tx) => nextBestBefore(tx, [s.variant]))).get(s.variant)).toBe(
      addDays(today, 30),
    );

    await buy(s, 1, `anna-${run}@example.com`);
    await buy(s, 1, `ANNA-${run}@example.com`); // dieselbe Adresse
    await buy(s, 1, `bernd-${run}@example.com`);
    await buy(s, 1, `test-${run}@example.com`, true); // Testbestellung
    const ebay = await buy(s, 1, `ebay-${run}@example.com`);
    await owner.update(orders).set({ channel: "ebay" }).where(eq(orders.id, ebay.id));

    const audience = await s.inTenant((tx) => recallAudience(tx, r1!.id));
    expect(audience.mail.map((m) => m.email).sort()).toEqual([
      `anna-${run}@example.com`,
      `bernd-${run}@example.com`,
    ]);
    expect(audience.marketplace.map((m) => m.number)).toEqual([ebay.number]);

    // Ohne Betreff abgelehnt, nichts gesperrt
    await expect(
      s.inTenant((tx) =>
        sendBatchRecall(tx, s.tenant, r1!.id, { subject: " ", body: "Text", userId: null }),
      ),
    ).rejects.toThrow(BatchError);
    expect((await s.inTenant((tx) => getBatch(tx, r1!.id)))!.blockedAt).toBeNull();

    const shopBefore = await shopStock(s);
    const sent = await s.inTenant((tx) =>
      sendBatchRecall(tx, s.tenant, r1!.id, {
        subject: "Rückruf",
        body: "Bitte nicht essen.",
        userId: null,
      }),
    );
    expect([sent.recipients, sent.marketplace]).toEqual([2, 1]);
    // Gesperrt: zählt nicht mehr im Shop, MHD im Shop springt auf die nächste Charge
    expect((await s.inTenant((tx) => getBatch(tx, r1!.id)))!.blockedAt).not.toBeNull();
    expect(await shopStock(s)).toBe(shopBefore! - 5);
    expect((await s.inTenant((tx) => nextBestBefore(tx, [s.variant]))).get(s.variant)).toBe(
      addDays(today, 90),
    );
    // Neue Bestellung kommt aus R2
    const after = await buy(s, 1);
    const byOrder = await s.inTenant((tx) => orderBatches(tx, [after.id]));
    expect(byOrder.get(`${after.id}:${s.variant}`)!.map((b) => b.number)).toEqual(["R2"]);

    // Mails eingereiht: zwei Käufer und eine Kopie
    const queued = await s.inTenant((tx) =>
      tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, "mail")),
    );
    const recallJobs = queued
      .map((j) => j.payload as { template?: string; recallId?: string; copy?: boolean })
      .filter((p) => p.template === "batch_recall" && p.recallId === sent.id);
    expect(recallJobs).toHaveLength(3);
    expect(recallJobs.filter((p) => p.copy)).toHaveLength(1);
    const ctx = await s.inTenant((tx) =>
      batchRecallMailContext(tx, sent.id, audience.mail[0]!.orderId),
    );
    expect([ctx!.number, ctx!.productTitle, ctx!.email?.toLowerCase()]).toEqual([
      "R1",
      "Kaffee",
      audience.mail[0]!.email,
    ]);
    expect((await s.inTenant((tx) => listBatchRecalls(tx, r1!.id))).map((r) => r.subject)).toEqual([
      "Rückruf",
    ]);
    // Festgehalten heißt festgehalten: kein Ändern, kein Löschen
    await expect(
      s.inTenant((tx) => tx.update(batchRecalls).set({ subject: "anders" })),
    ).rejects.toThrow();
    await expect(s.inTenant((tx) => tx.delete(batchRecalls))).rejects.toThrow();

    // Sperre aufheben: zählt wieder
    await s.inTenant((tx) => setBatchBlocked(tx, r1!.id, false));
    expect(await shopStock(s)).toBe(shopBefore! - 1);
  });

  it("Rückrufe anderer Firmen bleiben unsichtbar", async () => {
    const a = await setup();
    const b = await setup();
    await receive(a, 1, { number: "GEHEIM", bestBefore: null });
    const [batch] = await a.inTenant((tx) => listBatches(tx, a.variant));
    await a.inTenant((tx) =>
      sendBatchRecall(tx, a.tenant, batch!.id, { subject: "S", body: "B", userId: null }),
    );
    expect(await b.inTenant((tx) => tx.select().from(batchRecalls))).toHaveLength(0);
    await expect(b.inTenant((tx) => setBatchBlocked(tx, batch!.id, false))).rejects.toThrow(
      BatchError,
    );
    await expect(
      b.inTenant((tx) =>
        sendBatchRecall(tx, b.tenant, batch!.id, { subject: "S", body: "B", userId: null }),
      ),
    ).rejects.toThrow(BatchError);
  });

  it("Verkauf nach MHD über alle Shop-Lager, Angebotscharge fest (KI Automat Sprint 1)", async () => {
    const s = await setup();
    const other = await s.inTenant((tx) =>
      saveWarehouse(tx, s.tenant, {
        name: "Außenlager",
        street: "",
        postalCode: "",
        city: "",
        country: "DE",
        sellable: true,
      }),
    );
    // Im Standard-Lager das spätere MHD, im Außenlager das frühere
    await receive(s, 4, { number: "SPAET", bestBefore: addDays(today, 90) });
    await receive(s, 2); // ohne Charge im Standard-Lager
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, {
        variantId: s.variant,
        quantity: 3,
        reason: "receipt",
        warehouseId: other,
        batch: { number: "FRUEH", bestBefore: addDays(today, 20) },
      }),
    );
    await buy(s, 4);
    // Erst die 3 aus dem Außenlager (frühestes MHD), dann 1 aus SPAET; ohne Charge bleibt
    const left = await s.inTenant((tx) => listBatches(tx, s.variant, true));
    expect(left.map((b) => [b.number, b.onHand])).toEqual([
      ["FRUEH", 0],
      ["SPAET", 3],
    ]);
    expect((await s.inTenant((tx) => unbatchedStock(tx, s.variant))).get(s.main)).toBe(2);
    // Mit fester Charge: genau aus ihr, auch wenn eine frühere da wäre
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, {
        variantId: s.variant,
        quantity: 2,
        reason: "receipt",
        warehouseId: other,
        batch: { number: "NEU", bestBefore: addDays(today, 5) },
      }),
    );
    const spaet = left.find((b) => b.number === "SPAET")!;
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, {
        variantId: s.variant,
        quantity: -1,
        reason: "sale",
        batchId: spaet.id,
      }),
    );
    const after = await s.inTenant((tx) => listBatches(tx, s.variant));
    expect(after.map((b) => [b.number, b.onHand])).toEqual([
      ["NEU", 2],
      ["SPAET", 2],
    ]);
  });
});
