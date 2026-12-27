import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant, type Tx } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  cancelOrder,
  getOrder,
  getOrderMailContext,
  INVOICE_JOB,
  listOrders,
  MAIL_JOB,
  markOrderPaid,
  placeOrder,
  shipOrder,
} from "./queries/orders.js";
import { ordersToPack, packingOrders } from "./queries/packing.js";
import {
  getDeliveryNoteSettings,
  linesBySku,
  listShipments,
  planShipment,
  PARTIAL_SHIPPED_MAIL,
  setDeliveryNoteSettings,
  ShipmentError,
  shippableItems,
  shipPartial,
  updateShipmentTracking,
} from "./queries/shipments.js";
import { listShippingLabels, saveShippingLabel } from "./queries/shipping.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, shipmentItems, shops, tenants, user } from "./schema/index.js";

/* Versand ausbauen: Teillieferungen, Lieferschein je Sendung, Rechnung mit der letzten Sendung. */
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
const buyer = `teil-${run}@example.com`;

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
  const label = `ts-${created.length}`;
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
    const product = async (title: string) => {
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
            priceGross: 1000,
            taxRate: 19,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 20, reason: "receipt" });
      return variant;
    };
    return {
      tenant,
      inTenant,
      userId,
      shopId: shop!.id,
      zange: await product("Zange"),
      kohle: await product("Kohle"),
    };
  });
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function paidOrder(s: Setup, lines: [string, number][], paid = true) {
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
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: buyer,
    });
  });
  if (paid) await s.inTenant((tx) => markOrderPaid(tx, s.tenant, placed.id));
  const order = (await s.inTenant((tx) => getOrder(tx, placed.id)))!;
  const item = (variant: string) => order.items.find((i) => i.variantId === variant)!.id;
  return { order, item };
}

const jobsOf = (s: Setup, orderId: string, type: string) =>
  s.inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.type, type), sql`${jobs.payload}->>'orderId' = ${orderId}`)),
  );

describe("Teillieferungen", () => {
  it("versendet einen Teil: Status bleibt bezahlt, eigene Mail, keine Rechnung, Rest im Lieferschein", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [
      [s.zange, 3],
      [s.kohle, 1],
    ]);
    const result = await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 2 }],
        carrier: "dhl",
        trackingNumber: "00340434161094042557",
        userId: s.userId,
      }),
    );
    expect(result).toMatchObject({ status: "partial", number: 1 });
    const after = (await s.inTenant((tx) => getOrder(tx, order.id)))!;
    expect(after.status).toBe("paid");
    expect(after.partiallyShippedAt).not.toBeNull();
    expect(after.trackingNumber).toBeNull();

    const mails = await jobsOf(s, order.id, MAIL_JOB);
    expect(mails.map((j) => j.payload.template)).toContain(PARTIAL_SHIPPED_MAIL);
    expect(await jobsOf(s, order.id, INVOICE_JOB)).toHaveLength(0);

    // Packen: nur der offene Rest
    const [toPack] = (await s.inTenant((tx) => ordersToPack(tx))).filter((o) => o.id === order.id);
    expect(toPack).toMatchObject({ partial: true, items: 2 });
    const [rest] = await s.inTenant((tx) => packingOrders(tx, [order.id]));
    expect(rest!.lines.map((l) => [l.title, l.quantity]).sort()).toEqual([
      ["Kohle", 1],
      ["Zange", 1],
    ]);
    expect(rest!.partial).toEqual({ shipment: null, remaining: [] });

    // Lieferschein der ersten Sendung: 2 Zangen, es folgen 1 Zange und 1 Kohle
    const [first] = await s.inTenant((tx) =>
      packingOrders(tx, [order.id], {
        shipmentId: result.status === "partial" ? result.shipmentId : "",
      }),
    );
    expect(first!.lines.map((l) => [l.title, l.quantity])).toEqual([["Zange", 2]]);
    expect(first!.trackingNumber).toBe("00340434161094042557");
    expect(first!.partial?.shipment).toBe(1);
    expect(first!.partial?.remaining.map((r) => [r.title, r.quantity]).sort()).toEqual([
      ["Kohle", 1],
      ["Zange", 1],
    ]);

    // Liste „Teilweise versendet“ und kein Storno mehr
    const partial = await s.inTenant((tx) => listOrders(tx, { partial: true }));
    expect(partial.map((o) => o.id)).toEqual([order.id]);
    expect(await s.inTenant((tx) => cancelOrder(tx, s.tenant, order.id))).toBe(false);

    // Mail-Kontext kennt Sendungen und was offen ist
    const ctx = (await s.inTenant((tx) => getOrderMailContext(tx, order.id)))!;
    expect(ctx.shipments).toHaveLength(1);
    expect(ctx.shippable.map((i) => [i.title, i.open]).sort()).toEqual([
      ["Kohle", 1],
      ["Zange", 1],
    ]);
  });

  it("mit dem Rest ist die Bestellung versendet: letzte Sendung, Rechnung mit Sendungs-ID", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [
      [s.zange, 2],
      [s.kohle, 1],
    ]);
    await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.kohle), quantity: 1 }],
        carrier: "dhl",
        trackingNumber: null,
      }),
    );
    const done = await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 2 }],
        carrier: "dpd",
        trackingNumber: "123",
      }),
    );
    expect(done).toEqual({ status: "shipped" });
    const after = (await s.inTenant((tx) => getOrder(tx, order.id)))!;
    expect(after).toMatchObject({ status: "shipped", carrier: "dpd", trackingNumber: "123" });

    const shipments = await s.inTenant((tx) => listShipments(tx, order.id));
    expect(shipments.map((sh) => [sh.number, sh.final, sh.items.length])).toEqual([
      [1, false, 1],
      [2, true, 1],
    ]);
    const [invoice] = await jobsOf(s, order.id, INVOICE_JOB);
    expect(invoice!.payload).toMatchObject({ sendShippedMail: true, shipmentId: shipments[1]!.id });

    // Sendungsnummer der letzten Sendung ändern zieht die Bestellung mit
    await s.inTenant((tx) =>
      updateShipmentTracking(tx, order.id, shipments[1]!.id, {
        carrier: "dhl",
        trackingNumber: "9",
      }),
    );
    expect((await s.inTenant((tx) => getOrder(tx, order.id)))!.trackingNumber).toBe("9");
    // … die einer Teilsendung nicht
    await s.inTenant((tx) =>
      updateShipmentTracking(tx, order.id, shipments[0]!.id, {
        carrier: "dhl",
        trackingNumber: "7",
      }),
    );
    expect((await s.inTenant((tx) => getOrder(tx, order.id)))!.trackingNumber).toBe("9");
    // Falsche Bestellung: nichts
    expect(
      await s.inTenant((tx) =>
        updateShipmentTracking(tx, randomUUID(), shipments[0]!.id, {
          carrier: "dhl",
          trackingNumber: "1",
        }),
      ),
    ).toBe(false);
  });

  it("„Als versendet markieren“ nach einer Teilsendung schickt den Rest als letzte Sendung", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [[s.zange, 3]]);
    await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 1 }],
        carrier: "dhl",
        trackingNumber: null,
      }),
    );
    await s.inTenant((tx) =>
      shipOrder(tx, s.tenant, order.id, { carrier: "dhl", trackingNumber: null }),
    );
    const items = await s.inTenant((tx) => shippableItems(tx, order.id));
    expect(items.map((i) => [i.shipped, i.open])).toEqual([[3, 0]]);
    const shipments = await s.inTenant((tx) => listShipments(tx, order.id));
    expect(shipments.map((sh) => sh.items[0]!.quantity)).toEqual([1, 2]);
  });

  it("ohne Teilsendung bleibt der Versand wie bisher – keine Sendungszeilen", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [[s.zange, 2]]);
    const result = await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 2 }],
        carrier: "dhl",
        trackingNumber: null,
      }),
    );
    expect(result).toEqual({ status: "shipped" });
    expect(await s.inTenant((tx) => listShipments(tx, order.id))).toEqual([]);
    const [invoice] = await jobsOf(s, order.id, INVOICE_JOB);
    expect(invoice!.payload).not.toHaveProperty("shipmentId");
  });

  it("lehnt zu viel und Unbezahltes ab", async () => {
    const s = await setup();
    const ship = (orderId: string, orderItemId: string, quantity: number) =>
      s.inTenant((tx) =>
        shipPartial(tx, s.tenant, orderId, {
          lines: [{ orderItemId, quantity }],
          carrier: "dhl",
          trackingNumber: null,
        }),
      );
    const paid = await paidOrder(s, [[s.zange, 2]]);
    await expect(ship(paid.order.id, paid.item(s.zange), 3)).rejects.toThrow(
      "Höchstens 2 Stück sind bei einer Position noch offen.",
    );
    const open = await paidOrder(s, [[s.zange, 2]], false);
    await expect(ship(open.order.id, open.item(s.zange), 1)).rejects.toThrow(ShipmentError);
  });

  it("L3: Claude nennt Artikelnummer und Menge – verteilt auf offene Positionen", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [
      [s.zange, 2],
      [s.kohle, 3],
    ]);
    const [zange] = order.items.filter((i) => i.variantId === s.zange);
    await s.inTenant(async (tx) => {
      expect(
        await linesBySku(tx, order.id, [{ sku: zange!.sku.toLowerCase(), quantity: 2 }]),
      ).toEqual([{ orderItemId: item(s.zange), quantity: 2 }]);
      await expect(linesBySku(tx, order.id, [{ sku: "GIBTS-NICHT", quantity: 1 }])).rejects.toThrow(
        "GIBTS-NICHT: keine offene Position mit dieser Artikelnummer.",
      );
      await expect(linesBySku(tx, order.id, [{ sku: zange!.sku, quantity: 3 }])).rejects.toThrow(
        `${zange!.sku}: nur 2 offen.`,
      );
      // Prüfen ohne zu buchen
      expect(
        await planShipment(tx, order.id, [{ orderItemId: item(s.zange), quantity: 2 }]),
      ).toMatchObject({ completes: false });
      expect(await listShipments(tx, order.id)).toEqual([]);
    });
  });

  it("L3: Etikett je Teilsendung – danach ist ein neues Etikett möglich", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [[s.zange, 2]]);
    const label = (n: string) =>
      s.inTenant((tx) =>
        saveShippingLabel(tx, s.tenant, {
          orderId: order.id,
          provider: "dhl",
          shipmentId: n,
          parcelId: n,
          optionCode: "dhl-direct:V01PAK",
          optionName: "DHL Paket",
          carrierCode: "dhl",
          carrierName: "DHL",
          trackingNumber: n,
          weight: 500,
          test: true,
          createdBy: s.userId,
        }),
      );
    const first = await label("ETIKETT1");
    const part = await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 1 }],
        carrier: "dhl",
        trackingNumber: "ETIKETT1",
        labelId: first.id,
      }),
    );
    if (part.status !== "partial") throw new Error("keine Teilsendung");
    const second = await label("ETIKETT2");
    await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 1 }],
        carrier: "dhl",
        trackingNumber: "ETIKETT2",
        labelId: second.id,
      }),
    );
    const shipped = await s.inTenant((tx) => listShipments(tx, order.id));
    expect(shipped.map((sh) => [sh.number, sh.final, sh.labelId])).toEqual([
      [1, false, first.id],
      [2, true, second.id],
    ]);
    const labels = await s.inTenant((tx) => listShippingLabels(tx, order.id));
    expect(labels.every((l) => l.orderShipmentId)).toBe(true);
  });

  it("Sendungspositionen sind ein Nachweis: die App ändert sie nicht", async () => {
    const s = await setup();
    const { order, item } = await paidOrder(s, [[s.zange, 3]]);
    await s.inTenant((tx) =>
      shipPartial(tx, s.tenant, order.id, {
        lines: [{ orderItemId: item(s.zange), quantity: 1 }],
        carrier: "dhl",
        trackingNumber: null,
      }),
    );
    // Drizzle hängt die Postgres-Meldung als cause an
    const error = await s
      .inTenant((tx) => tx.update(shipmentItems).set({ quantity: 3 }))
      .then(
        () => null,
        (e: Error) => String((e.cause as Error | undefined)?.message ?? e.message),
      );
    expect(error).toMatch(/permission denied/);
  });

  it("speichert die Lieferschein-Einstellungen", async () => {
    const s = await setup();
    expect(await s.inTenant((tx) => getDeliveryNoteSettings(tx))).toEqual({
      inMail: false,
      afterShip: false,
    });
    await s.inTenant((tx) => setDeliveryNoteSettings(tx, { inMail: true, afterShip: false }));
    expect(await s.inTenant((tx) => getDeliveryNoteSettings(tx))).toEqual({
      inMail: true,
      afterShip: false,
    });
    const ctx = await s.inTenant(async (tx) => {
      const { order } = await paidOrder(s, [[s.zange, 1]]);
      return getOrderMailContext(tx, order.id);
    });
    expect(ctx!.shop.deliveryNoteInMail).toBe(true);
  });
});
