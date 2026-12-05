import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  and,
  bookStock,
  createDb,
  createSellingPlan,
  createTenant,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  eq,
  importSubscriptions,
  planRenewals,
  runMigrations,
  saveProduct,
  saveSubscriptionSettings,
  setPlanAssignments,
  schema,
  sql,
  withTenant,
} from "@wawisys/db";
import { berlinDay } from "@wawisys/db/subscriptions";
import { detectSubscriptionSource, suggestSubscriptionMapping } from "./subscription-fields.js";
import { buildSubscriptions } from "./subscriptions.js";

/* Abo-Umzug (S9, Schritt 4) gegen wawisys_test, als App-Rolle. */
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
const DAY = 24 * 60 * 60 * 1000;
const USER = randomUUID();
let tenant = "";
let planId = "";
const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);

beforeAll(async () => {
  await runMigrations(owner);
  await app
    .insert(schema.user)
    .values({ id: USER, name: "Umzug", email: `umzug-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: USER,
    companyName: "Umzug",
    slug: `umzug-${run}`,
  });
  planId = await inTenant(async (tx) => {
    for (const [title, sku] of [
      ["Espresso", "ESP"],
      ["Filterkaffee", "FIL"],
    ] as const) {
      await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku, ean: null, priceGross: 1490, taxRate: 7 }],
      });
    }
    for (const variant of await tx.select().from(schema.variants)) {
      await bookStock(tx, tenant, { variantId: variant.id, quantity: 500, reason: "receipt" });
    }
    await saveSubscriptionSettings(tx, tenant, {
      ...DEFAULT_SUBSCRIPTION_SETTINGS,
      enabled: true,
      invoiceMode: true,
    });
    const id = await createSellingPlan(tx, tenant, {
      name: "Alle 4 Wochen",
      active: true,
      intervalUnit: "week",
      intervalCount: 4,
      discount: { type: "percent", value: 10 },
      discountSteps: [],
      minDeliveries: null,
      maxDeliveries: null,
      setupFee: 0,
      minOrderValue: null,
      shipping: "normal",
      trial: { days: 14, percent: 100 },
    });
    await setPlanAssignments(tx, tenant, id, {
      productIds: (await tx.select({ id: schema.products.id }).from(schema.products)).map(
        (p) => p.id,
      ),
      variantIds: [],
      categoryIds: [],
    });
    return id;
  });
});

afterAll(async () => {
  await owner.delete(schema.tenants).where(eq(schema.tenants.id, tenant));
  await owner.delete(schema.user).where(eq(schema.user.id, USER));
  await owner.$client.end();
  await app.$client.end();
});

const SEAL = [
  "Subscription ID",
  "Status",
  "Customer email",
  "First name",
  "Last name",
  "Shipping address1",
  "Shipping zip",
  "Shipping city",
  "Shipping country code",
  "Next order date",
  "Billing interval",
  "Billing interval frequency",
  "SKU",
  "Quantity",
  "Price",
  "Created at",
  "mollie_customer_id",
  "mollie_mandate_id",
];

/** 100 laufende Seal-Abos; Nr. 1 mit zwei Positionen, Nr. 2 mit Mollie-Mandat, dazu ein gekündigtes */
function sealExport(next: string): string[][] {
  const rows: string[][] = [];
  for (let n = 1; n <= 100; n++) {
    rows.push([
      String(5000 + n),
      "ACTIVE",
      `kunde${n}-${run}@example.com`,
      "Erika",
      `Muster${n}`,
      "Hauptstr. 1",
      "10115",
      "Berlin",
      "DE",
      next,
      "week",
      "4",
      "ESP",
      "2",
      "13,41",
      "2025-03-14T10:00:00Z",
      n === 2 ? "cst_seal2" : "",
      n === 2 ? "mdt_seal2" : "",
    ]);
  }
  rows.splice(1, 0, [...rows[0]!.slice(0, 12), "FIL", "1", "12,00", "", "", ""]);
  rows.push([...rows[5]!.slice(0, 1).map(() => "5999"), "CANCELLED", ...rows[5]!.slice(2)]);
  return rows;
}

async function contracts() {
  return inTenant((tx) =>
    tx
      .select()
      .from(schema.subscriptionContracts)
      .where(sql`${schema.subscriptionContracts.importRef} like 'seal:%'`),
  );
}

describe("Abo-Umzug aus Seal", () => {
  const next = berlinDay(new Date(Date.now() + 5 * DAY));

  it("100 Abos: Probelauf ohne Änderung, dann Import mit Link-Mails; zweiter Import legt nichts an", async () => {
    expect(detectSubscriptionSource(SEAL)).toBe("seal");
    const built = buildSubscriptions(sealExport(next), suggestSubscriptionMapping(SEAL), "seal");
    expect(built.problems).toEqual([]);
    expect(built.skipped).toBe(1);
    expect(built.items).toHaveLength(100);

    const options = { userId: USER, notify: true };
    const dry = await inTenant((tx) =>
      importSubscriptions(tx, tenant, built.items, { ...options, dryRun: true }),
    );
    expect(dry).toEqual({ created: 100, existing: 0, withMandate: 1, linkMails: 99, problems: [] });
    expect(await contracts()).toHaveLength(0);

    const done = await inTenant((tx) =>
      importSubscriptions(tx, tenant, built.items, { ...options, dryRun: false }),
    );
    expect(done).toEqual(dry);
    const all = await contracts();
    expect(all).toHaveLength(100);

    const first = all.find((c) => c.importRef === "seal:5001")!;
    expect(first).toMatchObject({
      status: "active",
      paymentMode: "invoice",
      sellingPlanId: planId,
      deliveries: 0,
      anchorCycle: 1,
    });
    // Preis aus der Datei, ohne zusätzlichen Plan-Rabatt; Termin 9 Uhr Berliner Zeit
    expect(first.terms.discount).toEqual({ type: "none" });
    // Probezeit gilt nur für neue Kunden
    expect(first.terms.trial).toBeNull();
    expect(first.nextAt!.toLocaleString("de-DE", { timeZone: "Europe/Berlin" })).toMatch(
      /, 09:00:00$/,
    );
    expect(berlinDay(first.nextAt!)).toBe(next);
    expect(berlinDay(first.startedAt)).toBe("2025-03-14");
    const lines = await inTenant((tx) =>
      tx
        .select()
        .from(schema.subscriptionLines)
        .where(eq(schema.subscriptionLines.contractId, first.id)),
    );
    expect(lines.map((l) => [l.sku, l.quantity, l.basePrice])).toEqual([
      ["ESP", 2, 1341],
      ["FIL", 1, 1200],
    ]);
    const mandate = all.find((c) => c.importRef === "seal:5002")!;
    expect(mandate).toMatchObject({
      paymentMode: "charge",
      mollieCustomerId: "cst_seal2",
      mollieMandateId: "mdt_seal2",
    });

    const mails = await inTenant((tx) =>
      tx
        .select({ payload: schema.jobs.payload })
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.type, "mail"),
            sql`${schema.jobs.payload}->>'template' = 'subscription_migrated'`,
          ),
        ),
    );
    expect(mails).toHaveLength(100);
    expect(mails.filter((m) => typeof m.payload.token === "string")).toHaveLength(99);
    const customers = await inTenant((tx) =>
      tx.select({ id: schema.customers.id }).from(schema.customers),
    );
    expect(customers).toHaveLength(100);
    const events = await inTenant((tx) =>
      tx
        .select()
        .from(schema.subscriptionEvents)
        .where(eq(schema.subscriptionEvents.contractId, first.id)),
    );
    expect(events).toMatchObject([{ type: "created", actor: "merchant", userId: USER }]);

    const again = await inTenant((tx) =>
      importSubscriptions(tx, tenant, built.items, { ...options, dryRun: false }),
    );
    expect(again).toMatchObject({ created: 0, existing: 100 });
    expect(await contracts()).toHaveLength(100);
  });

  it("Planer legt am Termin die erste Lieferung als Rechnung an", async () => {
    const first = (await contracts()).find((c) => c.importRef === "seal:5001")!;
    const planned = await inTenant((tx) =>
      planRenewals(tx, tenant, new Date(first.nextAt!.getTime() + 60_000)),
    );
    // 99 als Rechnung, das Abo mit Mandat als Abbuchung
    expect(planned.invoices).toHaveLength(99);
    expect(planned.charges).toHaveLength(1);
    const [order] = await inTenant((tx) =>
      tx.select().from(schema.orders).where(eq(schema.orders.subscriptionContractId, first.id)),
    );
    expect(order).toMatchObject({ subscriptionCycle: 1, subtotal: 2 * 1341 + 1200 });
    // 100 Bestellungen auf einmal – braucht auf einem ausgelasteten Rechner über 5 Sekunden
  }, 20_000);

  it("Fehler je Abo: unbekannte SKU, Termin in der Vergangenheit, Adresse fehlt; Stripe nach Titel", async () => {
    const past = berlinDay(new Date(Date.now() - 3 * DAY));
    const items = buildSubscriptions(
      [
        [
          "sub_1",
          "active",
          "neu1@example.com",
          "Neu Eins",
          "",
          "",
          "",
          next,
          "month",
          "1",
          "",
          "Espresso",
          "1",
          "14.90",
        ],
        [
          "sub_2",
          "active",
          "neu2@example.com",
          "Neu Zwei",
          "Weg 2",
          "20095",
          "Hamburg",
          next,
          "month",
          "1",
          "GIBTSNICHT",
          "",
          "1",
          "",
        ],
        [
          "sub_3",
          "active",
          "neu3@example.com",
          "Neu Drei",
          "Weg 3",
          "20095",
          "Hamburg",
          past,
          "month",
          "1",
          "ESP",
          "",
          "1",
          "",
        ],
        [
          "sub_4",
          "trialing",
          `kunde3-${run}@example.com`,
          "",
          "",
          "",
          "",
          next,
          "month",
          "1",
          "",
          "Filterkaffee",
          "1",
          "",
        ],
      ],
      suggestSubscriptionMapping([
        "id",
        "Status",
        "Customer Email",
        "Customer Name",
        "Shipping Address 1",
        "Shipping Zip",
        "Shipping City",
        "Current Period End (UTC)",
        "Plan Interval",
        "Plan Interval Count",
        "SKU",
        "Product",
        "Quantity",
        "Amount",
      ]),
      "stripe",
    ).items;
    const result = await inTenant((tx) =>
      importSubscriptions(tx, tenant, items, { dryRun: false, userId: USER, notify: false }),
    );
    expect(result.created).toBe(1);
    expect(result.problems.map((p) => p.row)).toEqual([2, 3, 4]);
    expect(result.problems[0]!.message).toContain("Lieferadresse fehlt");
    expect(result.problems[1]!.message).toContain("„GIBTSNICHT“");
    expect(result.problems[2]!.message).toContain("Vergangenheit");
    // Bekannter Kunde aus dem Seal-Import: seine Adresse; monatlich gibt es keinen Plan
    const [stripe] = await inTenant((tx) =>
      tx
        .select()
        .from(schema.subscriptionContracts)
        .where(eq(schema.subscriptionContracts.importRef, "stripe:sub_4")),
    );
    expect(stripe).toMatchObject({
      sellingPlanId: null,
      shippingAddress: { name: "Erika Muster3", city: "Berlin" },
    });
    expect(stripe!.terms).toMatchObject({
      intervalUnit: "month",
      intervalCount: 1,
      name: "Filterkaffee",
    });
  });
});
