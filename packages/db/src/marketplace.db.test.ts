import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import type { MarketplaceOrder } from "./ebay.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  updateMarketplaceSettings,
  listingSource,
  cancelMarketplaceOrder,
  getMarketplaceConnection,
  importMarketplaceOrder,
  listingsWithTask,
  markListingAccepted,
  marketplaceLines,
  listingsToPush,
  listListings,
  marketplaceAccountDeleted,
  marketplaceTenants,
  markListingPushed,
  markShipmentReported,
  openRefreshToken,
  saveListingDraft,
  saveMarketplaceConnection,
  setListingResult,
  setReturnTracking,
  shipmentsToReport,
  updateListingDetails,
} from "./queries/marketplace.js";
import { endSale, startSale } from "./queries/sales.js";
import { normalizeOttoOrder, type OttoOrder } from "./otto.js";
import { getOrder, shipOrder } from "./queries/orders.js";
import { shipPartial } from "./queries/shipments.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { derivedKeyring } from "./secret-box.js";
import {
  customers,
  marketplaceConnections,
  orders,
  shipments,
  tenants,
  user,
} from "./schema/index.js";

/* Marktplätze (Phase N): Verbindung, Bestandsabgleich, Bestell-Import, Versand, Kontolöschung. */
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
const keys = { keyring: derivedKeyring("test-geheimnis-mindestens-32-zeichen"), legacy: [] };
const address = {
  name: "Mia Empfänger",
  street: "Allee 5",
  postalCode: "53111",
  city: "Bonn",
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
  const label = `ebay-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const sku = `E-${run}-${label}`;
  const variant = await inTenant(async (tx) => {
    const id = await saveProduct(tx, tenant, {
      title: "Kaffee",
      description: "Kräftig",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku, ean: null, priceGross: 1290, taxRate: 7 }],
    });
    return (await getProduct(tx, id))!.variants[0]!.id;
  });
  await inTenant((tx) =>
    bookStock(tx, tenant, { variantId: variant, quantity: 5, reason: "receipt" }),
  );
  return { tenant, inTenant, variant, sku };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const ebayOrder = (s: Setup, id: string, quantity: number): MarketplaceOrder => ({
  orderId: id,
  createdAt: new Date("2026-12-24T08:00:00Z"),
  buyer: `kaeufer-${run}`,
  email: `abc-${run}@members.ebay.com`,
  phone: null,
  billingAddress: address,
  shippingAddress: address,
  note: "",
  lines: [{ lineItemId: "1", sku: s.sku, title: "Kaffee", quantity, lineTotal: 1290 * quantity }],
  shippingCost: 490,
});

const connect = (s: Setup, accountId = `u-${s.tenant}`) =>
  s.inTenant((tx) =>
    saveMarketplaceConnection(
      tx,
      s.tenant,
      {
        channel: "ebay",
        accountId,
        accountName: "laden_1",
        refreshToken: "v^1.1#erneuern",
        refreshTokenExpiresIn: 3600,
      },
      keys,
    ),
  );

describe("Marktplätze", () => {
  it("speichert das Token verschlüsselt und findet die Firma für den Abgleich", async () => {
    const s = await setup();
    await connect(s);
    const connection = (await s.inTenant((tx) => getMarketplaceConnection(tx, "ebay")))!;
    expect(connection.refreshTokenEncrypted).not.toContain("erneuern");
    expect(openRefreshToken(connection, keys)).toBe("v^1.1#erneuern");
    expect(await marketplaceTenants(app, "ebay")).toContain(s.tenant);
    // Andere Firma sieht die Verbindung nicht
    const other = await setup();
    expect(await other.inTenant((tx) => getMarketplaceConnection(tx, "ebay"))).toBeNull();
  });

  it("schickt nur geänderten Bestand und Preis", async () => {
    const s = await setup();
    await connect(s);
    const listing = await s.inTenant((tx) =>
      saveListingDraft(tx, s.tenant, {
        channel: "ebay",
        variantId: s.variant,
        categoryId: "179185",
        categoryName: "Kaffee",
        price: null,
        aspects: {},
      }),
    );
    // Entwurf: nichts zu übertragen
    expect(await s.inTenant((tx) => listingsToPush(tx, "ebay"))).toEqual([]);
    await s.inTenant((tx) =>
      setListingResult(tx, listing.id, {
        status: "active",
        offerId: "o-1",
        listingId: "l-1",
        quantity: 5,
        price: 1290,
      }),
    );
    expect(await s.inTenant((tx) => listingsToPush(tx, "ebay"))).toEqual([]);
    await s.inTenant((tx) =>
      bookStock(tx, s.tenant, { variantId: s.variant, quantity: -2, reason: "shrinkage" }),
    );
    const due = await s.inTenant((tx) => listingsToPush(tx, "ebay"));
    expect(due).toEqual([
      { id: listing.id, sku: s.sku, offerId: "o-1", quantity: 3, price: 1290, pushedPrice: 1290 },
    ]);
    await s.inTenant((tx) => markListingPushed(tx, listing.id, { quantity: 3, price: 1290 }));
    expect(await s.inTenant((tx) => listingsToPush(tx, "ebay"))).toEqual([]);
    // Eigener eBay-Preis zählt als Änderung
    await s.inTenant((tx) =>
      saveListingDraft(tx, s.tenant, {
        channel: "ebay",
        variantId: s.variant,
        categoryId: "179185",
        categoryName: "Kaffee",
        price: 1490,
        aspects: {},
      }),
    );
    expect((await s.inTenant((tx) => listingsToPush(tx, "ebay")))[0]?.price).toBe(1490);
    const rows = await s.inTenant((tx) => listListings(tx, "ebay"));
    expect(rows[0]).toMatchObject({ sku: s.sku, status: "active", onHand: 3, shopPrice: 1290 });
  });

  it("befristeter Rabatt (N12): nur eingeschaltet, eigener Preis sinkt mit, danach wieder normal", async () => {
    const s = await setup();
    await connect(s);
    const save = (price: number | null) =>
      s.inTenant((tx) =>
        saveListingDraft(tx, s.tenant, {
          channel: "ebay",
          variantId: s.variant,
          categoryId: "179185",
          categoryName: "Kaffee",
          price,
          aspects: {},
        }),
      );
    const listing = await save(null);
    await s.inTenant((tx) =>
      setListingResult(tx, listing.id, {
        status: "active",
        offerId: "o-1",
        listingId: "l-1",
        quantity: 5,
        price: 1290,
      }),
    );
    const due = async () =>
      (await s.inTenant((tx) => listingsToPush(tx, "ebay"))).map((l) => l.price);
    const source = (channel: "ebay" | "amazon") =>
      s.inTenant(async (tx) => (await listingSource(tx, channel, s.variant))!.price);
    const productId = (await s.inTenant((tx) => listListings(tx, "ebay")))[0]!.productId;
    const sale = await s.inTenant((tx) =>
      startSale(tx, s.tenant, { productId, percent: 20, endsOn: "2099-12-31", userId: null }),
    );
    // Aus (Vorgabe): eBay behält den normalen Preis
    expect(await due()).toEqual([]);
    expect(await source("ebay")).toBe(1290);
    await s.inTenant((tx) => updateMarketplaceSettings(tx, "ebay", { sales: true }));
    expect(await due()).toEqual([1032]);
    expect(await source("ebay")).toBe(1032);
    // Der Schalter gilt je Marktplatz
    expect(await source("amazon")).toBe(1290);
    await s.inTenant((tx) => markListingPushed(tx, listing.id, { quantity: 5, price: 1032 }));
    expect(await due()).toEqual([]);
    // Eigener Preis: derselbe Prozentsatz
    await save(1490);
    expect(await due()).toEqual([1192]);
    const [row] = await s.inTenant((tx) => listListings(tx, "ebay"));
    expect(row).toMatchObject({ price: 1490, shopPrice: 1290, channelPrice: 1192 });
    await save(null);
    // Rabatt vorbei: der normale Preis geht wieder raus
    await s.inTenant((tx) => endSale(tx, sale.id, "manual"));
    expect(await due()).toEqual([1290]);
  });

  it("legt eine eBay-Bestellung einmal an, bezahlt und mit Bestandsbuchung", async () => {
    const s = await setup();
    const first = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-1`, 2)),
    );
    expect(first.status).toBe("created");
    if (first.status !== "created") return;
    expect(first.order).toMatchObject({
      status: "paid",
      channel: "ebay",
      channelOrderId: `o-${run}-1`,
      channelBuyer: `kaeufer-${run}`,
      paymentProvider: "ebay",
      subtotal: 2580,
      shippingCost: 490,
      total: 3070,
    });
    expect(first.order.taxes).toHaveProperty("7");
    expect(first.shortages).toEqual([]);
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(3);
    const again = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-1`, 2)),
    );
    expect(again).toEqual({ status: "exists", orderId: first.order.id });
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(3);
  });

  it("legt eine Amazon-Bestellung ohne Kundenkonto an, getrennt von eBay", async () => {
    const s = await setup();
    await s.inTenant((tx) =>
      saveMarketplaceConnection(
        tx,
        s.tenant,
        { channel: "amazon", accountId: "A1SELLER", accountName: "Laden", refreshToken: "Atzr|x" },
        keys,
      ),
    );
    await connect(s);
    expect(await marketplaceTenants(app, "amazon")).toContain(s.tenant);
    const input = {
      ...ebayOrder(s, `302-${run}`, 1),
      buyer: "",
      email: `abc-${run}@marketplace.amazon.de`,
    };
    const result = await s.inTenant((tx) => importMarketplaceOrder(tx, s.tenant, "amazon", input));
    expect(result.status).toBe("created");
    if (result.status !== "created") return;
    expect(result.order).toMatchObject({
      channel: "amazon",
      paymentProvider: "amazon",
      customerId: null,
      channelBuyer: null,
    });
    expect(result.order.note).toContain(`Amazon-Bestellung 302-${run}`);
    const known = await s.inTenant((tx) =>
      tx.select().from(customers).where(eq(customers.email, input.email)),
    );
    expect(known).toEqual([]);
    // Dieselbe Nummer bei eBay ist eine andere Bestellung
    const ebay = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `302-${run}`, 1)),
    );
    expect(ebay.status).toBe("created");
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(3);
    // Versand ohne Sendungsnummer: nicht meldbar, Hinweis in der Notiz, danach nicht mehr offen
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, result.order.id, { carrier: null, trackingNumber: null }),
    );
    const due = await s.inTenant((tx) => shipmentsToReport(tx, "amazon"));
    expect(due).toMatchObject([{ orderId: result.order.id, trackingNumber: null }]);
    await s.inTenant((tx) =>
      markShipmentReported(tx, result.order.id, "Bitte in Seller Central bestätigen."),
    );
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "amazon"))).toEqual([]);
    const [shipped] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, result.order.id)),
    );
    expect(shipped!.note).toMatch(
      /^Amazon-Bestellung 302-.*\nBitte in Seller Central bestätigen\.$/s,
    );
  });

  it("OTTO: Bestellung ohne Kundenkonto, Stücke je SKU, Versand mit Retouren-Sendungsnummer", async () => {
    const s = await setup();
    await s.inTenant((tx) =>
      saveMarketplaceConnection(
        tx,
        s.tenant,
        { channel: "otto", accountId: "P-1", accountName: "Partner 1", refreshToken: "inst-1" },
        keys,
      ),
    );
    expect(await marketplaceTenants(app, "otto")).toContain(s.tenant);
    const connection = await s.inTenant((tx) => getMarketplaceConnection(tx, "otto"));
    expect(openRefreshToken(connection!, keys)).toBe("inst-1");
    const position = (id: string) => ({
      positionItemId: id,
      fulfillmentStatus: "PROCESSABLE" as const,
      itemValueGrossPrice: { amount: 12.9, currency: "EUR" },
      product: { sku: s.sku, productTitle: "Kaffee" },
    });
    const otto: OttoOrder = {
      salesOrderId: randomUUID(),
      orderNumber: `O${run}`,
      orderDate: "2026-12-28T10:00:00Z",
      positionItems: [position("p1"), position("p2")],
      deliveryAddress: {
        firstName: "Olga",
        lastName: "Otto",
        street: "Weg",
        houseNumber: "1",
        zipCode: "22179",
        city: "Hamburg",
        countryCode: "DEU",
        email: `olga-${run}@example.test`,
      },
      initialDeliveryFees: [
        { deliveryFeeAmount: { amount: 4.95, currency: "EUR" }, positionItemIds: ["p1", "p2"] },
      ],
    };
    const result = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "otto", normalizeOttoOrder(otto)),
    );
    if (result.status !== "created") throw new Error("nicht angelegt");
    expect(result.order).toMatchObject({
      channel: "otto",
      channelOrderId: `O${run}`,
      paymentProvider: "otto",
      customerId: null,
      total: 2 * 1290 + 495,
    });
    expect(result.order.note).toContain(`OTTO-Bestellung O${run}`);
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(3);
    const known = await s.inTenant((tx) =>
      tx
        .select()
        .from(customers)
        .where(eq(customers.email, `olga-${run}@example.test`)),
    );
    expect(known).toEqual([]);

    // Versand mit Retouren-Sendungsnummer (an Bestellung und letzter Sendung)
    await s.inTenant(async (tx) => {
      await shipOrder(tx, s.tenant, result.order.id, { carrier: "dhl", trackingNumber: "HIN1" });
      await setReturnTracking(tx, result.order.id, null, {
        returnCarrier: "hermes",
        returnTrackingNumber: "RUECK1",
      });
    });
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "otto"))).toMatchObject([
      {
        channelOrderId: `O${run}`,
        carrier: "dhl",
        trackingNumber: "HIN1",
        returnCarrier: "hermes",
        returnTrackingNumber: "RUECK1",
      },
    ]);
    // Leere Nummer löscht beides
    await s.inTenant((tx) =>
      setReturnTracking(tx, result.order.id, null, {
        returnCarrier: "dhl",
        returnTrackingNumber: null,
      }),
    );
    const [cleared] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, result.order.id)),
    );
    expect([cleared!.returnCarrier, cleared!.returnTrackingNumber]).toEqual([null, null]);
  });

  it("OTTO: lange Kategorienamen, laufende Übertragung, angenommen ohne Bestand", async () => {
    const s = await setup();
    const category = "Kaffeevollautomat mit Milchsystem und Mahlwerk";
    const listing = await s.inTenant((tx) =>
      saveListingDraft(tx, s.tenant, {
        channel: "otto",
        variantId: s.variant,
        categoryId: category,
        categoryName: "Kaffeemaschinen",
        price: null,
        aspects: { Farbe: ["schwarz"] },
        details: { brandId: "B1", brandName: "Marke", safety: null },
      }),
    );
    expect(listing.details).toEqual({ brandId: "B1", brandName: "Marke", safety: null });
    await s.inTenant((tx) =>
      updateListingDetails(tx, listing.id, { taskId: "task-1", taskPrice: 1032 }),
    );
    expect(await s.inTenant((tx) => listingsWithTask(tx, "otto"))).toEqual([
      { id: listing.id, sku: s.sku, taskId: "task-1", taskPrice: 1032, variantId: s.variant },
    ]);
    await s.inTenant((tx) =>
      markListingAccepted(tx, listing.id, { offerId: s.sku, listingId: "task-1", price: 1290 }),
    );
    expect(await s.inTenant((tx) => listingsWithTask(tx, "otto"))).toEqual([]);
    const [row] = await s.inTenant((tx) => listListings(tx, "otto"));
    expect(row).toMatchObject({
      status: "active",
      offerId: s.sku,
      pushedQuantity: null,
      pushedPrice: 1290,
      details: { brandId: "B1" },
    });
    // Bestand fehlt noch bei OTTO, der Preis ist schon da
    expect(await s.inTenant((tx) => listingsToPush(tx, "otto"))).toEqual([
      { id: listing.id, sku: s.sku, offerId: s.sku, quantity: 5, price: 1290, pushedPrice: 1290 },
    ]);
  });

  it("nimmt die Bestellung auch an, wenn der Bestand nicht reicht", async () => {
    const s = await setup();
    const result = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-2`, 7)),
    );
    expect(result.status).toBe("created");
    if (result.status !== "created") return;
    expect(result.shortages).toEqual([`${s.sku}: 2 fehlen`]);
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(0);
    const [order] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, result.order.id)),
    );
    expect(order!.note).toContain("Bestand reichte nicht");
  });

  it("storniert vor dem Versand und meldet den Versand genau einmal", async () => {
    const s = await setup();
    const a = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-3`, 1)),
    );
    const b = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-4`, 1)),
    );
    if (a.status !== "created" || b.status !== "created") throw new Error("nicht angelegt");
    expect(
      await s.inTenant((tx) => cancelMarketplaceOrder(tx, s.tenant, "ebay", `o-${run}-3`)),
    ).toBe(true);
    expect((await s.inTenant((tx) => stockForVariants(tx, [s.variant]))).get(s.variant)).toBe(4);
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "ebay"))).toEqual([]);
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, b.order.id, { carrier: "dhl", trackingNumber: "00340434" }),
    );
    const due = await s.inTenant((tx) => shipmentsToReport(tx, "ebay"));
    expect(due).toMatchObject([
      {
        orderId: b.order.id,
        channelOrderId: `o-${run}-4`,
        carrier: "dhl",
        trackingNumber: "00340434",
      },
    ]);
    // Versendet lässt sich nicht mehr über den Marktplatz stornieren
    expect(
      await s.inTenant((tx) => cancelMarketplaceOrder(tx, s.tenant, "ebay", `o-${run}-4`)),
    ).toBe(false);
    await s.inTenant((tx) => markShipmentReported(tx, b.order.id));
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "ebay"))).toEqual([]);
  });

  it("L3: meldet Teilsendungen einzeln mit ihren Positionen, die letzte schließt die Bestellung", async () => {
    const s = await setup();
    const imported = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-t`, 3)),
    );
    if (imported.status !== "created") throw new Error("nicht angelegt");
    const order = (await s.inTenant((tx) => getOrder(tx, imported.order.id)))!;
    expect(order.items[0]!.channelLineId).toBe("1");
    const part = await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: order.items[0]!.id, quantity: 1 }],
        carrier: "dhl",
        trackingNumber: "TEIL1",
      }),
    );
    expect(part.status).toBe("partial");
    const first = await s.inTenant((tx) => shipmentsToReport(tx, "ebay"));
    expect(first).toMatchObject([
      {
        orderId: order.id,
        shipmentNumber: 1,
        trackingNumber: "TEIL1",
        items: [{ lineItemId: "1", sku: s.sku, quantity: 1 }],
      },
    ]);
    await s.inTenant((tx) => markShipmentReported(tx, order.id, undefined, first[0]!.shipmentId));
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "ebay"))).toEqual([]);
    // Bestellung noch nicht als gemeldet vermerkt – erst mit der letzten Sendung
    const [open] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, order.id)),
    );
    expect(open!.channelReportedAt).toBeNull();
    // Der Rest als letzte Sendung
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, order.id, { carrier: "dhl", trackingNumber: "REST2" }),
    );
    const last = await s.inTenant((tx) => shipmentsToReport(tx, "ebay"));
    expect(last).toMatchObject([
      { shipmentNumber: 2, trackingNumber: "REST2", items: [{ lineItemId: "1", quantity: 2 }] },
    ]);
    await s.inTenant((tx) => markShipmentReported(tx, order.id, undefined, last[0]!.shipmentId));
    expect(await s.inTenant((tx) => shipmentsToReport(tx, "ebay"))).toEqual([]);
    const [done] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, order.id)),
    );
    expect(done!.channelReportedAt).not.toBeNull();
    const rows = await s.inTenant((tx) =>
      tx.select().from(shipments).where(eq(shipments.orderId, order.id)),
    );
    expect(rows.every((r) => r.channelReportedAt)).toBe(true);
  });

  it("L3: ordnet Positionen über die ID zu, ältere über die Artikelnummer", () => {
    const lines = [
      { id: "L1", sku: "A" },
      { id: "L2", sku: "B" },
    ];
    expect(
      marketplaceLines(
        [
          { lineItemId: null, sku: "B", quantity: 2 },
          { lineItemId: "L1", sku: "egal", quantity: 1 },
        ],
        lines,
      ),
    ).toEqual([
      { id: "L2", quantity: 2 },
      { id: "L1", quantity: 1 },
    ]);
    expect(() => marketplaceLines([{ lineItemId: null, sku: "X", quantity: 1 }], lines)).toThrow(
      /Position X fehlt/,
    );
  });

  it("löscht bei Kontoschließung Verbindung und Mitgliedsname, die Bestellung bleibt", async () => {
    const s = await setup();
    const account = `u-${run}-del`;
    await connect(s, account);
    const imported = await s.inTenant((tx) =>
      importMarketplaceOrder(tx, s.tenant, "ebay", ebayOrder(s, `o-${run}-5`, 1)),
    );
    if (imported.status !== "created") throw new Error("nicht angelegt");
    // Die App darf die Tabelle nur über die Funktion firmenübergreifend ändern
    expect(
      await marketplaceAccountDeleted(app, "ebay", { userId: account, username: `kaeufer-${run}` }),
    ).toBeGreaterThanOrEqual(2);
    expect(await s.inTenant((tx) => getMarketplaceConnection(tx, "ebay"))).toBeNull();
    const [order] = await s.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, imported.order.id)),
    );
    expect(order!.channelBuyer).toBeNull();
    expect(order!.total).toBe(1780);
    const rows = await app.select().from(marketplaceConnections);
    expect(rows).toEqual([]);
  });
});
