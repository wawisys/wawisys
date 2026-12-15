import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, CartError, createCart, getCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  applyPaymentStatus,
  cancelOrder,
  getOrderMailContext,
  markOrderPaid,
  placeOrder,
} from "./queries/orders.js";
import {
  createSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
  setPlanAssignments,
  setProductSubscriptionOnly,
  type SellingPlanInput,
} from "./queries/selling-plans.js";
import { bookStock } from "./queries/stock.js";
import {
  contractsForOrder,
  createContractsForOrder,
  createSubscriptionCancellation,
  needsCancelButton,
} from "./queries/subscription-contracts.js";
import { createTenant } from "./queries/tenants.js";
import {
  jobs,
  shops,
  subscriptionCancellations,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionEvents,
  subscriptionLines,
  tenants,
  user,
} from "./schema/index.js";
import { deliveryDate } from "./subscription-rules.js";

/* Abschluss eines Abos (Sprint S2): Vertrag bei Zahlung, Vorkasse, Storno, Kündigungsbutton. */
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
let coffeeProduct = "";
let coffee = "";
let teaProduct = "";
let tea = "";
let fourWeeks = "";
let monthly = "";
let minimum = "";

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

const plan = (overrides: Partial<SellingPlanInput> = {}): SellingPlanInput => ({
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
  ...overrides,
});

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);

/** Korb mit Abo-Positionen und Bestellung daraus, wie die Kasse sie anlegt */
async function subscribe(
  lines: [variant: string, quantity: number, planId: string | null][],
  extra: Partial<Parameters<typeof placeOrder>[1]> = {},
) {
  const email = extra.email ?? `abo-${run}@example.com`;
  return inTenant(async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    for (const [variant, quantity, planId] of lines)
      await addToCart(tx, tenant, cartId, variant, quantity, planId);
    return placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "mollie",
      note: "",
      test: false,
      smallBusiness: false,
      awaitPayment: true,
      allowSubscriptions: true,
      ...extra,
    });
  });
}

const mandate = { customerId: "cst_test1", mandateId: "mdt_test1" };

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("subcon-a");
  other = await makeTenant("subcon-b");
  await inTenant(async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    const product = async (title: string, sku: string, priceGross: number) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku, ean: null, priceGross, taxRate: 7 }],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 50, reason: "receipt" });
      return [id, variant] as const;
    };
    [coffeeProduct, coffee] = await product("Espresso", `E-${run}`, 1490);
    [teaProduct, tea] = await product("Grüntee", `T-${run}`, 900);
    await saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: true });
    fourWeeks = await createSellingPlan(tx, tenant, plan());
    monthly = await createSellingPlan(
      tx,
      tenant,
      plan({ name: "Jeden Monat", intervalUnit: "month", intervalCount: 1, setupFee: 300 }),
    );
    minimum = await createSellingPlan(tx, tenant, plan({ name: "Mindestens 3", minDeliveries: 3 }));
    for (const id of [fourWeeks, monthly, minimum]) {
      await setPlanAssignments(tx, tenant, id, {
        productIds: [coffeeProduct, teaProduct],
        variantIds: [],
        categoryIds: [],
      });
    }
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Vertrag bei Zahlung", () => {
  it("Mollie bezahlt → Vertrag aktiv mit Mandat, Lieferung 1, nächster Termin in 4 Wochen", async () => {
    const order = await subscribe([
      [coffee, 2, fourWeeks],
      [tea, 1, null],
    ]);
    // Vor der Zahlung gibt es keinen Vertrag
    expect(await inTenant((tx) => contractsForOrder(tx, order.id))).toEqual([]);
    expect(await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate))).toBe(
      "paid",
    );

    const [contract, ...rest] = await inTenant((tx) => contractsForOrder(tx, order.id));
    expect(rest).toEqual([]);
    expect(contract).toMatchObject({
      status: "active",
      paymentMode: "charge",
      mollieCustomerId: "cst_test1",
      mollieMandateId: "mdt_test1",
      email: `abo-${run}@example.com`,
      deliveries: 1,
      sellingPlanId: fourWeeks,
      shopId,
    });
    expect(contract!.terms.name).toBe("Alle 4 Wochen");
    expect(contract!.nextAt!.getTime()).toBe(
      deliveryDate(contract!.startedAt, "week", 4, 2).getTime(),
    );
    // Nur die Abo-Position wird Vertragsposition, mit dem Grundpreis ohne Rabatt
    const lines = await inTenant((tx) =>
      tx.select().from(subscriptionLines).where(eq(subscriptionLines.contractId, contract!.id)),
    );
    expect(lines.map((l) => [l.variantId, l.quantity, l.basePrice])).toEqual([[coffee, 2, 1490]]);
    const cycles = await inTenant((tx) =>
      tx.select().from(subscriptionCycles).where(eq(subscriptionCycles.contractId, contract!.id)),
    );
    expect(cycles.map((c) => [c.cycle, c.status, c.orderId])).toEqual([[1, "paid", order.id]]);
    const events = await inTenant((tx) =>
      tx.select().from(subscriptionEvents).where(eq(subscriptionEvents.contractId, contract!.id)),
    );
    expect(events.map((e) => [e.type, e.actor])).toEqual([["created", "customer"]]);

    // Bestätigungsmail kennt das Abo mit Vertragsnummer
    const ctx = await inTenant((tx) => getOrderMailContext(tx, order.id));
    expect(ctx!.subscriptions).toMatchObject([
      { name: "Alle 4 Wochen", contractNumber: contract!.number, lines: [{ quantity: 2 }] },
    ]);
  });

  it("zweiter Aufruf für dieselbe Bestellung legt nichts doppelt an", async () => {
    const order = await subscribe([[coffee, 1, fourWeeks]]);
    await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate));
    // Webhook und Rückkehr gleichzeitig: beide sehen „bezahlt“
    expect(
      await inTenant((tx) => createContractsForOrder(tx, tenant, order.id, { mode: "charge" })),
    ).toEqual([]);
    expect(await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate))).toBe(
      null,
    );
    expect(await inTenant((tx) => contractsForOrder(tx, order.id))).toHaveLength(1);
  });

  it("abgebrochene Zahlung legt keinen Vertrag an", async () => {
    const order = await subscribe([[coffee, 1, fourWeeks]]);
    expect(
      await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "canceled", mandate)),
    ).toBe("cancelled");
    expect(await inTenant((tx) => contractsForOrder(tx, order.id))).toEqual([]);
  });

  it("zwei Pläne in einer Bestellung → zwei Verträge mit fortlaufenden Nummern", async () => {
    const order = await subscribe([
      [coffee, 1, fourWeeks],
      [tea, 2, monthly],
      [coffee, 1, monthly],
    ]);
    await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate));
    const contracts = await inTenant((tx) => contractsForOrder(tx, order.id));
    expect(contracts.map((c) => c.terms.name).sort()).toEqual(["Alle 4 Wochen", "Jeden Monat"]);
    const [a, b] = contracts.map((c) => c.number);
    expect(b).toBe(a! + 1);
    const monthlyContract = contracts.find((c) => c.terms.name === "Jeden Monat")!;
    const lines = await inTenant((tx) =>
      tx
        .select()
        .from(subscriptionLines)
        .where(eq(subscriptionLines.contractId, monthlyContract.id)),
    );
    // Die Einrichtungsgebühr ist keine Vertragsposition
    expect(lines.map((l) => l.variantId).sort()).toEqual([coffee, tea].sort());
  });

  it("Vorkasse: Vertrag im Rechnungsmodus erst mit dem Zahlungseingang, dazu eine Mail", async () => {
    const order = await subscribe([[coffee, 1, fourWeeks]], {
      paymentProvider: "prepayment",
      awaitPayment: false,
    });
    expect(await inTenant((tx) => contractsForOrder(tx, order.id))).toEqual([]);
    // Bestätigung bei Vorkasse kennt die Bedingungen schon, noch ohne Vertragsnummer
    const before = await inTenant((tx) => getOrderMailContext(tx, order.id));
    expect(before!.subscriptions).toMatchObject([{ name: "Alle 4 Wochen", contractNumber: null }]);
    expect(await inTenant((tx) => markOrderPaid(tx, tenant, order.id))).toBe(true);
    const [contract] = await inTenant((tx) => contractsForOrder(tx, order.id));
    expect(contract).toMatchObject({ paymentMode: "invoice", mollieMandateId: null });
    const mails = await inTenant((tx) =>
      tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.type, "mail"), sql`${jobs.payload}->>'orderId' = ${order.id}`)),
    );
    expect(mails.map((m) => (m.payload as { template: string }).template)).toContain(
      "subscription_started",
    );
  });

  it("Storno der ersten Bestellung beendet den Vertrag", async () => {
    const order = await subscribe([[coffee, 1, fourWeeks]]);
    await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate));
    await inTenant((tx) => cancelOrder(tx, tenant, order.id));
    const [contract] = await inTenant((tx) => contractsForOrder(tx, order.id));
    expect(contract).toMatchObject({ status: "ended", nextAt: null });
  });

  it("anderer Tenant sieht keine Verträge", async () => {
    const order = await subscribe([[coffee, 1, fourWeeks]]);
    await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate));
    const seen = await withTenant(app, other, (tx) => tx.select().from(subscriptionContracts));
    expect(seen).toEqual([]);
    expect(await withTenant(app, other, (tx) => contractsForOrder(tx, order.id))).toEqual([]);
  });
});

describe("Kündigungsbutton", () => {
  async function paidContract(planId: string, email = `kuendigen-${randomUUID()}@example.com`) {
    const order = await subscribe([[coffee, 1, planId]], { email });
    await inTenant((tx) => applyPaymentStatus(tx, tenant, order.id, "paid", mandate));
    return (await inTenant((tx) => contractsForOrder(tx, order.id)))[0]!;
  }
  const input = (contract: string, email: string) => ({
    name: "Erika Mustermann",
    email,
    contract,
    kind: "ordinary" as const,
    reason: "",
    effectiveDate: null,
  });

  it("passt Nummer und E-Mail: sofort gekündigt, keine weitere Lieferung", async () => {
    const contract = await paidContract(fourWeeks);
    const result = await inTenant((tx) =>
      createSubscriptionCancellation(
        tx,
        tenant,
        input(`Abo ${contract.number}`, contract.email.toUpperCase()),
      ),
    );
    expect(result.endsAfterDelivery).toBe(1);
    expect(result.cancellation).toMatchObject({ applied: true, contractId: contract.id });
    const [after] = await inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after).toMatchObject({ status: "cancelled", endsAfterDelivery: 1, nextAt: null });
    const mails = await inTenant((tx) =>
      tx
        .select()
        .from(jobs)
        .where(sql`${jobs.payload}->>'cancellationId' = ${result.cancellation.id}`),
    );
    expect(mails.map((m) => (m.payload as { template: string }).template).sort()).toEqual([
      "cancellation_confirmation",
      "cancellation_notification",
    ]);
  });

  it("Mindestlaufzeit: endet erst nach der 3. Lieferung, nächster Termin bleibt", async () => {
    const contract = await paidContract(minimum);
    const result = await inTenant((tx) =>
      createSubscriptionCancellation(tx, tenant, input(String(contract.number), contract.email)),
    );
    expect(result.endsAfterDelivery).toBe(3);
    const [after] = await inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after!.status).toBe("cancelled");
    expect(after!.nextAt).toEqual(contract.nextAt);
  });

  it("falsche E-Mail, außerordentlich oder zum Datum: gespeichert, aber der Händler prüft", async () => {
    const contract = await paidContract(fourWeeks);
    const wrong = await inTenant((tx) =>
      createSubscriptionCancellation(tx, tenant, input(String(contract.number), "x@example.com")),
    );
    expect(wrong.cancellation).toMatchObject({ applied: false, contractId: null });
    const extraordinary = await inTenant((tx) =>
      createSubscriptionCancellation(tx, tenant, {
        ...input(String(contract.number), contract.email),
        kind: "extraordinary",
        reason: "Umzug ins Ausland",
      }),
    );
    expect(extraordinary.cancellation).toMatchObject({ applied: false, contractId: contract.id });
    const dated = await inTenant((tx) =>
      createSubscriptionCancellation(tx, tenant, {
        ...input(String(contract.number), contract.email),
        effectiveDate: "2027-01-31",
      }),
    );
    expect(dated.endsAfterDelivery).toBeNull();
    const [after] = await inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after!.status).toBe("active");
  });

  it("nur zur Prüfung (zu viele Versuche): passt, wirkt aber nicht sofort", async () => {
    const contract = await paidContract(fourWeeks);
    const result = await inTenant((tx) =>
      createSubscriptionCancellation(tx, tenant, {
        ...input(String(contract.number), contract.email),
        reviewOnly: true,
      }),
    );
    expect(result.endsAfterDelivery).toBeNull();
    expect(result.cancellation).toMatchObject({ applied: false, contractId: contract.id });
    const [after] = await inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after!.status).toBe("active");
  });

  it("anderer Tenant: gleiche Nummer trifft nicht, Kündigungen bleiben getrennt", async () => {
    const contract = await paidContract(fourWeeks);
    const result = await withTenant(app, other, (tx) =>
      createSubscriptionCancellation(tx, other, input(String(contract.number), contract.email)),
    );
    expect(result.cancellation.contractId).toBeNull();
    const seen = await withTenant(app, other, (tx) => tx.select().from(subscriptionCancellations));
    expect(seen.map((c) => c.id)).toEqual([result.cancellation.id]);
    const [after] = await inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after!.status).toBe("active");
  });

  it("Knopf im Fuß, solange Abos an sind oder eins läuft", async () => {
    expect(await inTenant((tx) => needsCancelButton(tx))).toBe(true);
    expect(await withTenant(app, other, (tx) => needsCancelButton(tx))).toBe(false);
    // Abos aus, aber es laufen noch welche: Knopf bleibt
    await inTenant((tx) =>
      saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: false }),
    );
    expect(await inTenant((tx) => needsCancelButton(tx))).toBe(true);
    await inTenant((tx) =>
      saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: true }),
    );
  });
});

describe("Nur im Abo", () => {
  it("gilt nur, solange es für die Variante ein Abo gibt", async () => {
    await inTenant((tx) => setProductSubscriptionOnly(tx, teaProduct, true));
    const cartId = await inTenant((tx) => createCart(tx, tenant, shopId));
    const add = () =>
      inTenant((tx) => addToCart(tx, tenant, cartId, tea, 1)).then(
        () => "ok",
        (e: unknown) => (e instanceof CartError ? e.code : Promise.reject(e)),
      );
    expect(await add()).toBe("subscription_only");
    // Abos ausgeschaltet: Artikel ist wieder einmalig kaufbar statt unverkäuflich
    await inTenant((tx) =>
      saveSubscriptionSettings(tx, tenant, { ...DEFAULT_SUBSCRIPTION_SETTINGS, enabled: false }),
    );
    expect(await add()).toBe("ok");
    const cart = await inTenant((tx) => getCart(tx, cartId, shopId));
    expect(cart!.lines[0]!.subscriptionProblem).toBeNull();
    await inTenant(async (tx) => {
      await saveSubscriptionSettings(tx, tenant, {
        ...DEFAULT_SUBSCRIPTION_SETTINGS,
        enabled: true,
      });
      await setProductSubscriptionOnly(tx, teaProduct, false);
    });
  });
});
