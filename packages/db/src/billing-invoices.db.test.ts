import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BillingSeller } from "./billing-invoice-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { BillingError, createPendingSubscription } from "./queries/billing.js";
import {
  BILLING_INVOICE_JOB,
  getBillingInvoice,
  listBillingInvoices,
  markBillingInvoiceMailed,
  recordTariffPayment,
  recordTariffRefund,
} from "./queries/billing-invoices.js";
import { createTenant } from "./queries/tenants.js";
import {
  billingInvoiceNumbers,
  billingInvoices,
  companyProfiles,
  jobs,
  subscriptions,
  tenants,
  user,
} from "./schema/index.js";

/* Rechnungen an Händler (Sprint T3) gegen wawisys_test, als App-Rolle. */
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
let tenantA = "";
let tenantB = "";
let tenantC = "";
let userA = "";
let subA = "";
let subB = "";

const seller: BillingSeller = {
  name: "Studio Luy UG (haftungsbeschränkt)",
  street: "Norderreihe 21",
  postalCode: "22767",
  city: "Hamburg",
  country: "DE",
  email: "hello@wawisys.com",
  phone: null,
  vatId: "DE459298622",
  taxNumber: null,
  bankAccountHolder: null,
  iban: null,
  bic: null,
  register: ["Amtsgericht Hamburg, HRB 195975"],
};

async function newUser(name: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name, email: `${name}-${run}@wawisys.test` });
  return id;
}

async function newSubscription(tenantId: string, paypalId: string) {
  return withTenant(app, tenantId, async (tx) => {
    const [row] = await tx
      .insert(subscriptions)
      .values({
        tenantId,
        plan: "shop",
        billing: "monthly",
        netCents: 1290,
        status: "active",
        paypalId,
      })
      .returning();
    return row!;
  });
}

beforeAll(async () => {
  await runMigrations(owner);
  userA = await newUser("rg-a");
  tenantA = await createTenant(app, {
    ownerUserId: userA,
    companyName: "Rechnung A GmbH",
    slug: `rg-a-${run}`,
  });
  tenantB = await createTenant(app, {
    ownerUserId: await newUser("rg-b"),
    companyName: "Rechnung B",
    slug: `rg-b-${run}`,
  });
  tenantC = await createTenant(app, {
    ownerUserId: await newUser("rg-c"),
    companyName: "Rechnung C AG",
    slug: `rg-c-${run}`,
  });
  await withTenant(app, tenantA, (tx) =>
    tx
      .update(companyProfiles)
      .set({ street: "Wollweg 3", postalCode: "20095", city: "Hamburg", email: "buero@a.test" }),
  );
  await withTenant(app, tenantB, (tx) =>
    tx.update(companyProfiles).set({ street: "Am Hafen 1", postalCode: "28195", city: "Bremen" }),
  );
  // C sitzt in Österreich – Weg A: vorerst kein Tarif
  await withTenant(app, tenantC, (tx) =>
    tx
      .update(companyProfiles)
      .set({ street: "Ring 1", postalCode: "1010", city: "Wien", country: "AT" }),
  );
  subA = (await newSubscription(tenantA, `I-A-${run}`)).id;
  subB = (await newSubscription(tenantB, `I-B-${run}`)).id;
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB}, ${tenantC})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const payment = (tenantId: string, subscriptionId: string, paypalId: string, tx: string) => ({
  tenantId,
  subscription: {
    id: subscriptionId,
    plan: "shop" as const,
    billing: "monthly" as const,
    paypalId,
  },
  transactionId: tx,
  grossCents: 1535,
  paidAt: new Date("2026-12-25T09:00:00Z"),
  seller,
});

describe("Rechnungen an Händler (T3)", () => {
  it("je Zahlung genau eine Rechnung mit fortlaufender Nummer über alle Firmen, Mail eingereiht", async () => {
    const first = await withTenant(app, tenantA, (tx) =>
      recordTariffPayment(tx, payment(tenantA, subA, `I-A-${run}`, `TX-A1-${run}`)),
    );
    expect(first).not.toBeNull();
    expect(first!.displayNumber).toMatch(/^WS-2026-\d{5}$/);
    expect(first!).toMatchObject({
      kind: "invoice",
      netCents: 1290,
      taxCents: 245,
      grossCents: 1535,
    });
    expect(first!.data.buyer).toMatchObject({
      name: "Rechnung A GmbH",
      street: "Wollweg 3",
      email: `rg-a-${run}@wawisys.test`,
    });
    expect(first!.data.service).toEqual({
      periodStart: "2026-12-25",
      periodEnd: "2027-01-24",
      reference: `I-A-${run}`,
    });

    // Webhook und stündlicher Lauf melden dieselbe Zahlung noch einmal
    const again = await withTenant(app, tenantA, (tx) =>
      recordTariffPayment(tx, payment(tenantA, subA, `I-A-${run}`, `TX-A1-${run}`)),
    );
    expect(again).toBeNull();

    const other = await withTenant(app, tenantB, (tx) =>
      recordTariffPayment(tx, payment(tenantB, subB, `I-B-${run}`, `TX-B1-${run}`)),
    );
    expect(other!.number).toBe(first!.number + 1);

    const queued = await withTenant(app, tenantA, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, BILLING_INVOICE_JOB)),
    );
    expect(queued.map((j) => j.payload)).toEqual([{ invoiceId: first!.id }]);
  });

  it("Gutschriften: Rest beim Wechsel, danach höchstens der offene Betrag, jeder Anlass einmal", async () => {
    const partial = await withTenant(app, tenantA, (tx) =>
      recordTariffRefund(tx, {
        tenantId: tenantA,
        transactionId: `TX-A1-${run}`,
        key: `wechsel-${run}`,
        grossCents: 1000,
        refundedAt: new Date("2027-01-05T09:00:00Z"),
        reason: "Tarifwechsel – nicht genutzter Rest",
      }),
    );
    expect(partial).toMatchObject({
      kind: "credit",
      grossCents: 1000,
      netCents: 840,
      taxCents: 160,
    });
    expect(partial!.displayNumber).toMatch(/^WS-2027-\d{5}$/);
    expect(partial!.data.creditNote).toMatchObject({
      reason: "Tarifwechsel – nicht genutzter Rest",
      refund: "refunded",
    });
    expect(partial!.data.payment.paidAt).toBe("2027-01-05");

    const repeat = await withTenant(app, tenantA, (tx) =>
      recordTariffRefund(tx, {
        tenantId: tenantA,
        transactionId: `TX-A1-${run}`,
        key: `wechsel-${run}`,
        grossCents: 1000,
        refundedAt: new Date(),
        reason: "x",
      }),
    );
    expect(repeat).toBeNull();

    // Rückbuchung der ganzen Zahlung: nur noch der Rest von 5,35 €
    const rest = await withTenant(app, tenantA, (tx) =>
      recordTariffRefund(tx, {
        tenantId: tenantA,
        transactionId: `TX-A1-${run}`,
        key: `rueckbuchung-TX-A1-${run}`,
        grossCents: null,
        refundedAt: new Date("2027-01-06T09:00:00Z"),
        reason: "Rückbuchung bei PayPal",
      }),
    );
    expect(rest!.grossCents).toBe(535);
    const nothing = await withTenant(app, tenantA, (tx) =>
      recordTariffRefund(tx, {
        tenantId: tenantA,
        transactionId: `TX-A1-${run}`,
        key: `noch-eine-${run}`,
        grossCents: null,
        refundedAt: new Date(),
        reason: "x",
      }),
    );
    expect(nothing).toBeNull();

    // Ohne Rechnung keine Gutschrift
    const orphan = await withTenant(app, tenantA, (tx) =>
      recordTariffRefund(tx, {
        tenantId: tenantA,
        transactionId: `TX-UNBEKANNT-${run}`,
        key: `waise-${run}`,
        grossCents: null,
        refundedAt: new Date(),
        reason: "x",
      }),
    );
    expect(orphan).toBeNull();

    const list = await withTenant(app, tenantA, (tx) => listBillingInvoices(tx));
    expect(list.map((i) => i.kind)).toEqual(["credit", "credit", "invoice"]);
  });

  it("jede Firma sieht nur ihre Belege; unveränderbar bis auf den Versandvermerk", async () => {
    const [a] = await withTenant(app, tenantA, (tx) => listBillingInvoices(tx));
    expect(await withTenant(app, tenantB, (tx) => getBillingInvoice(tx, a!.id))).toBeNull();
    const fromB = await withTenant(app, tenantB, (tx) => listBillingInvoices(tx));
    expect(fromB).toHaveLength(1);

    await withTenant(app, tenantA, (tx) => markBillingInvoiceMailed(tx, a!.id));
    expect(
      (await withTenant(app, tenantA, (tx) => getBillingInvoice(tx, a!.id)))!.mailedAt,
    ).not.toBeNull();

    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.update(billingInvoices).set({ grossCents: 1 }).where(eq(billingInvoices.id, a!.id)),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.delete(billingInvoices).where(eq(billingInvoices.id, a!.id)),
      ),
    ).rejects.toThrow();
    await expect(
      app
        .update(billingInvoiceNumbers)
        .set({ last: 0 })
        .where(eq(billingInvoiceNumbers.year, 2026)),
    ).rejects.toThrow();
  });

  it("Weg A: ohne Anschrift oder mit Sitz außerhalb Deutschlands kein Tarif", async () => {
    await expect(
      withTenant(app, tenantC, (tx) =>
        createPendingSubscription(tx, tenantC, { plan: "shop", billing: "monthly", userId: userA }),
      ),
    ).rejects.toThrow(/nur für Firmen mit Sitz in Deutschland/);
    await withTenant(app, tenantC, (tx) =>
      tx.update(companyProfiles).set({ country: "DE", street: null }),
    );
    const error = await withTenant(app, tenantC, (tx) =>
      createPendingSubscription(tx, tenantC, { plan: "shop", billing: "monthly", userId: userA }),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BillingError);
    expect((error as Error).message).toMatch(/Anschrift/);
  });
});
