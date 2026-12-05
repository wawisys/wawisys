import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart, listShippingZones } from "./queries/cart.js";
import { markOrderPaid, placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  cancelShippingLabel,
  connectShippingAccount,
  dhlTrackingTenants,
  disconnectShippingAccount,
  dueDhlTrackingLabels,
  getShippingAccount,
  listShippingLabels,
  orderParcelWeight,
  ordersAwaitingLabel,
  saveDhlTracking,
  saveShippingLabel,
  setZoneShippingOption,
  updateDhlSettings,
  updateShippingLabelStatus,
  updateShippingSettings,
  zoneOptionFor,
} from "./queries/shipping.js";
import { createTenant } from "./queries/tenants.js";
import { products, shops, tenants, user } from "./schema/index.js";

/* Versandetiketten (Sprint P1): Zugang, Versandart je Zone, Gewicht je Variante. */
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

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "ship", email: `ship-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Versand",
    slug: `ship-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Anders",
    slug: `ship2-${run}`,
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Versandetiketten – Einrichtung", () => {
  it("verbindet, speichert Einstellungen, tauscht Schlüssel ohne sie zu verlieren", async () => {
    await inTenant((tx) =>
      connectShippingAccount(tx, tenant, {
        provider: "sendcloud",
        publicKey: "pub-1",
        secretEncrypted: "v1.x.y.z",
        keyHint: "abcd",
      }),
    );
    await inTenant((tx) =>
      updateShippingSettings(tx, "sendcloud", {
        senderAddressId: "42",
        senderLabel: "Bergkern GmbH",
        labelFormat: "a6",
        packagingWeight: 120,
        defaultWeight: 400,
      }),
    );
    await inTenant((tx) =>
      connectShippingAccount(tx, tenant, {
        provider: "sendcloud",
        publicKey: "pub-2",
        secretEncrypted: "v1.a.b.c",
        keyHint: "wxyz",
      }),
    );
    expect(await inTenant((tx) => getShippingAccount(tx))).toMatchObject({
      publicKey: "pub-2",
      keyHint: "wxyz",
      senderAddressId: "42",
      labelFormat: "a6",
      packagingWeight: 120,
      defaultWeight: 400,
    });
    // Die andere Firma sieht den Zugang nicht
    expect(await withTenant(app, other, (tx) => getShippingAccount(tx))).toBeNull();
    // Ungültige Gewichte lehnt die Datenbank ab
    await expect(
      inTenant((tx) =>
        updateShippingSettings(tx, "sendcloud", {
          senderAddressId: null,
          senderLabel: null,
          labelFormat: "a4",
          packagingWeight: -1,
          defaultWeight: 400,
        }),
      ),
    ).rejects.toThrow();
  });

  it("Versandart je Zone; Trennen vergisst sie", async () => {
    const [zone] = await inTenant((tx) => listShippingZones(tx));
    expect(zone).toBeDefined();
    await inTenant((tx) =>
      setZoneShippingOption(tx, zone!.id, { code: "dhl:paket", name: "DHL – Paket" }),
    );
    expect((await inTenant((tx) => listShippingZones(tx)))[0]).toMatchObject({
      shippingOptionCode: "dhl:paket",
      shippingOptionName: "DHL – Paket",
    });
    // Fremde Zone lässt sich nicht ändern
    expect(await withTenant(app, other, (tx) => setZoneShippingOption(tx, zone!.id, null))).toBe(
      false,
    );
    await inTenant((tx) => disconnectShippingAccount(tx, "sendcloud"));
    expect(await inTenant((tx) => getShippingAccount(tx))).toBeNull();
    expect((await inTenant((tx) => listShippingZones(tx)))[0]!.shippingOptionCode).toBeNull();
  });

  it("Gewicht je Variante: speichern, unverändert lassen, löschen", async () => {
    const variant = (weight?: number | null) => ({
      optionValues: {},
      sku: `W-${run}`,
      ean: null,
      priceGross: 990,
      taxRate: 19,
      ...(weight !== undefined ? { weight } : {}),
    });
    const base = {
      title: "Salz",
      description: "",
      categoryId: null,
      active: true,
      options: [],
    };
    const id = await inTenant((tx) =>
      saveProduct(tx, tenant, { ...base, variants: [variant(250)] }),
    );
    const weightOf = async () => (await inTenant((tx) => getProduct(tx, id)))!.variants[0]!;
    const v = await weightOf();
    expect(v.weight).toBe(250);
    await inTenant((tx) =>
      saveProduct(tx, tenant, { ...base, id, variants: [{ ...variant(), id: v.id }] }),
    );
    expect((await weightOf()).weight).toBe(250);
    await inTenant((tx) =>
      saveProduct(tx, tenant, { ...base, id, variants: [{ ...variant(null), id: v.id }] }),
    );
    expect((await weightOf()).weight).toBeNull();
  });

  it("Paketgewicht, Versandart je Land und Etiketten einer Bestellung", async () => {
    const product = (title: string, sku: string, weight: number | null) =>
      inTenant(async (tx) => {
        const id = await saveProduct(tx, tenant, {
          title,
          description: "",
          categoryId: null,
          active: true,
          options: [],
          variants: [{ optionValues: {}, sku, ean: null, priceGross: 1000, taxRate: 19, weight }],
        });
        const variant = (await getProduct(tx, id))!.variants[0]!.id;
        await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
        return { id, variant };
      });
    const heavy = await product("Glas", `G-${run}`, 300);
    const plain = await product("Tuch", `T-${run}`, null);
    const digital = await product("E-Book", `E-${run}`, 0);
    await inTenant((tx) =>
      tx.update(products).set({ delivery: "none" }).where(eq(products.id, digital.id)),
    );
    const order = await inTenant(async (tx) => {
      const shopId = (await tx.select().from(shops))[0]!.id;
      const cartId = await createCart(tx, tenant, shopId);
      await addToCart(tx, tenant, cartId, heavy.variant, 2);
      await addToCart(tx, tenant, cartId, plain.variant, 1);
      await addToCart(tx, tenant, cartId, digital.variant, 1);
      const address = {
        name: "Erika Mustermann",
        street: "Hauptstr. 1",
        postalCode: "10115",
        city: "Berlin",
        country: "DE",
      };
      return placeOrder(tx, {
        tenantId: tenant,
        shopId,
        cartId,
        email: `erika-${run}@example.com`,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
      });
    });
    // 2 × 300 g + 1 × Standard 400 g + Verpackung 150 g; das E-Book zählt nicht
    expect(
      await inTenant((tx) =>
        orderParcelWeight(tx, order.id, { defaultWeight: 400, packagingWeight: 150 }),
      ),
    ).toBe(1150);

    const [zone] = await inTenant((tx) => listShippingZones(tx));
    await inTenant((tx) =>
      setZoneShippingOption(tx, zone!.id, { code: "dhl:paket", name: "DHL – Paket" }),
    );
    expect(await inTenant((tx) => zoneOptionFor(tx, zone!.countries[0]!))).toEqual({
      code: "dhl:paket",
      name: "DHL – Paket",
    });
    expect(await inTenant((tx) => zoneOptionFor(tx, "XX"))).toBeNull();

    const label = await inTenant((tx) =>
      saveShippingLabel(tx, tenant, {
        orderId: order.id,
        provider: "sendcloud",
        shipmentId: "sh_1",
        parcelId: "p_1",
        optionCode: "dhl:paket",
        optionName: "DHL – Paket",
        trackingNumber: "00340434",
        weight: 1150,
      }),
    );
    expect(label.status).toBe("created");

    // Sammeletiketten (Schritt 3): bezahlt und ohne aktives Etikett
    const waiting = async () => (await inTenant((tx) => ordersAwaitingLabel(tx))).map((o) => o.id);
    expect(await waiting()).not.toContain(order.id); // noch nicht bezahlt
    await inTenant((tx) => markOrderPaid(tx, tenant, order.id));
    expect(await waiting()).not.toContain(order.id); // hat ein Etikett

    // Zustellstatus (Webhook): ältere Meldungen überschreiben keine neueren
    const at = (iso: string) => new Date(iso);
    await inTenant((tx) =>
      updateShippingLabelStatus(tx, "p_1", {
        id: 3,
        message: "Unterwegs",
        at: at("2026-11-04T10:00:00Z"),
      }),
    );
    await inTenant((tx) =>
      updateShippingLabelStatus(tx, "p_1", {
        id: 11,
        message: "Zugestellt",
        at: at("2026-11-05T10:00:00Z"),
      }),
    );
    expect(
      await inTenant((tx) =>
        updateShippingLabelStatus(tx, "p_1", {
          id: 3,
          message: "Unterwegs",
          at: at("2026-11-04T12:00:00Z"),
        }),
      ),
    ).toBeNull();
    expect((await inTenant((tx) => listShippingLabels(tx, order.id)))[0]).toMatchObject({
      statusId: 11,
      statusMessage: "Zugestellt",
      deliveredAt: at("2026-11-05T10:00:00Z"),
    });
    // Die andere Firma kann den Status nicht ändern
    expect(
      await withTenant(app, other, (tx) =>
        updateShippingLabelStatus(tx, "p_1", { id: 2000, message: "x", at: new Date() }),
      ),
    ).toBeNull();

    expect(await inTenant((tx) => cancelShippingLabel(tx, label.id))).toBe(true);
    expect(await waiting()).toContain(order.id); // storniert → wartet wieder
    expect(await inTenant((tx) => cancelShippingLabel(tx, label.id))).toBe(false);
    expect((await inTenant((tx) => listShippingLabels(tx, order.id)))[0]).toMatchObject({
      status: "cancelled",
    });
    // Andere Firma sieht die Etiketten nicht und kann keine an fremde Bestellungen hängen
    expect(await withTenant(app, other, (tx) => listShippingLabels(tx, order.id))).toEqual([]);
    await expect(
      withTenant(app, other, (tx) =>
        saveShippingLabel(tx, other, {
          orderId: order.id,
          provider: "sendcloud",
          shipmentId: "x",
          parcelId: "x",
          optionCode: "x",
          optionName: "x",
          weight: 1,
        }),
      ),
    ).rejects.toThrow();
  });

  it("DHL direkt neben Sendcloud: eigene Einstellungen, Trennen nur je Anbieter", async () => {
    const zones = await inTenant((tx) => listShippingZones(tx));
    await inTenant(async (tx) => {
      await connectShippingAccount(tx, tenant, {
        provider: "sendcloud",
        publicKey: "pub",
        secretEncrypted: "v1.a.b.c",
        keyHint: "abcd",
      });
      await connectShippingAccount(tx, tenant, {
        provider: "dhl",
        publicKey: "gkp-user",
        secretEncrypted: "v1.d.e.f",
        keyHint: "user",
      });
      expect(
        await updateDhlSettings(tx, {
          billingNumbers: { V01PAK: "33333333330101" },
          sender: {
            name: "Umzug GmbH",
            street: "Salzweg",
            houseNumber: "3",
            postalCode: "83435",
            city: "Bad Reichenhall",
            country: "DE",
            email: "",
            phone: "",
          },
          sandbox: true,
          labelFormat: "a6",
          packagingWeight: 100,
          defaultWeight: 300,
        }),
      ).toBe(true);
      await setZoneShippingOption(tx, zones[0]!.id, {
        code: "dhl-direct:V01PAK",
        name: "DHL direkt – Paket",
      });
      if (zones[1])
        await setZoneShippingOption(tx, zones[1].id, {
          code: "dpd:classic",
          name: "DPD – Classic",
        });
    });
    expect(await inTenant((tx) => getShippingAccount(tx, "dhl"))).toMatchObject({
      billingNumbers: { V01PAK: "33333333330101" },
      sandbox: true,
      sender: { city: "Bad Reichenhall" },
    });
    // Sendcloud trennen lässt die DHL-Versandart stehen
    await inTenant((tx) => disconnectShippingAccount(tx, "sendcloud"));
    const after = await inTenant((tx) => listShippingZones(tx));
    expect(after.find((z) => z.id === zones[0]!.id)!.shippingOptionCode).toBe("dhl-direct:V01PAK");
    if (zones[1]) expect(after.find((z) => z.id === zones[1]!.id)!.shippingOptionCode).toBeNull();
    expect(await inTenant((tx) => getShippingAccount(tx, "dhl"))).not.toBeNull();
    await inTenant((tx) => disconnectShippingAccount(tx, "dhl"));
    expect((await inTenant((tx) => listShippingZones(tx)))[0]!.shippingOptionCode).toBeNull();
  });

  it("DHL-Sendungsverfolgung: nur offene echte Sendungen, Zustellung beendet die Abfragen", async () => {
    const order = await inTenant(async (tx) => {
      const id = await saveProduct(tx, tenant, {
        title: "Paket",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `D-${run}`,
            ean: null,
            priceGross: 500,
            taxRate: 19,
            weight: 200,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 5, reason: "receipt" });
      const shopId = (await tx.select().from(shops))[0]!.id;
      const cartId = await createCart(tx, tenant, shopId);
      await addToCart(tx, tenant, cartId, variant, 1);
      const address = {
        name: "Max Muster",
        street: "Weg 2",
        postalCode: "83435",
        city: "Bad Reichenhall",
        country: "DE",
      };
      return placeOrder(tx, {
        tenantId: tenant,
        shopId,
        cartId,
        email: `max-${run}@example.com`,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
      });
    });
    const dhl = (no: string, extra: { test?: boolean } = {}) =>
      inTenant((tx) =>
        saveShippingLabel(tx, tenant, {
          orderId: order.id,
          provider: "dhl",
          shipmentId: no,
          parcelId: no,
          optionCode: "dhl-direct:V01PAK",
          optionName: "DHL direkt – Paket",
          trackingNumber: no,
          weight: 350,
          ...extra,
        }),
      );
    const a = await dhl(`0034${run}1`);
    const b = await dhl(`0034${run}2`);
    await dhl(`0034${run}3`, { test: true }); // Sandbox – kennt die Sendungsverfolgung nicht
    const cancelled = await dhl(`0034${run}4`);
    await inTenant((tx) => cancelShippingLabel(tx, cancelled.id));

    const now = new Date();
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const due = (checkedBefore = now) =>
      inTenant((tx) => dueDhlTrackingLabels(tx, { since, checkedBefore, limit: 10 }));
    expect((await due()).map((l) => l.id).sort()).toEqual([a.id, b.id].sort());
    expect(await dhlTrackingTenants(app, since)).toContain(tenant);
    expect(await dhlTrackingTenants(app, new Date(now.getTime() + 60_000))).not.toContain(tenant);

    // Abgefragt, DHL kennt die Sendung noch nicht → erst nach der Pause wieder dran
    await inTenant((tx) => saveDhlTracking(tx, a.id, now, null));
    expect((await due()).map((l) => l.id)).toEqual([b.id]);
    expect((await due(new Date(now.getTime() + 1000))).map((l) => l.id)).toEqual([b.id, a.id]);

    // Unterwegs, dann zugestellt; eine ältere Meldung überschreibt nichts
    await inTenant((tx) =>
      saveDhlTracking(tx, b.id, now, {
        message: "Die Sendung wurde zugestellt.",
        at: new Date("2026-11-05T10:00:00Z"),
        delivered: true,
      }),
    );
    await inTenant((tx) =>
      saveDhlTracking(tx, b.id, now, {
        message: "In Zustellung",
        at: new Date("2026-11-05T08:00:00Z"),
        delivered: false,
      }),
    );
    const saved = (await inTenant((tx) => listShippingLabels(tx, order.id))).find(
      (l) => l.id === b.id,
    );
    expect(saved).toMatchObject({
      statusMessage: "Die Sendung wurde zugestellt.",
      deliveredAt: new Date("2026-11-05T10:00:00Z"),
    });
    expect((await due(new Date(now.getTime() + 1000))).map((l) => l.id)).toEqual([a.id]);
    // Die andere Firma sieht nichts
    expect(
      await withTenant(app, other, (tx) =>
        dueDhlTrackingLabels(tx, { since, checkedBefore: now, limit: 10 }),
      ),
    ).toEqual([]);
  });
});
