import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  applyPaymentStatus,
  cancelOrder,
  markOrderPaid,
  setOrderPayment,
} from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import {
  pendingRenewalCharges,
  planRenewals,
  renewalQuote,
  subscriptionDueTenants,
  SUBSCRIPTION_CHARGE_JOB,
} from "./queries/subscription-renewals.js";
import { jobs, subscriptionCycles, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { deliveryDate } from "./subscription-rules.js";

/* Verlängerungen (Sprint S3): Planer, Bestellung, Abbuchung, Lager, Rechnungsmodus, zwei Worker. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 6 },
);
const run = randomUUID().slice(0, 8);
const created: string[] = [];
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const world = worldFactory(app, run, created);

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

describe("Uhr vorstellen", () => {
  it("3 Verlängerungen: Erinnerung, Bestellung mit Staffelpreis, Abbuchung, Lager, nächster Termin", async () => {
    const w = await world({
      plan: { discountSteps: [{ from: 3, discount: { type: "percent", value: 15 } }] },
    });
    const start = w.contract.startedAt;
    expect(await w.stock()).toBe(48);
    expect(w.contract.nextAt!.getTime()).toBe(deliveryDate(start, "week", 4, 2).getTime());

    // Vier Tage vorher: noch nichts. Drei Tage vorher: Erinnerung, noch keine Bestellung
    expect((await w.plan(new Date(w.contract.nextAt!.getTime() - 4 * DAY))).reminders).toBe(0);
    const early = await w.plan(new Date(w.contract.nextAt!.getTime() - 3 * DAY + HOUR));
    expect(early).toMatchObject({ reminders: 1, charges: [] });
    expect(await w.mails()).toContain("subscription_reminder");

    const expected = [
      { cycle: 2, unit: 1341 }, // 10 %
      { cycle: 3, unit: 1266 }, // Staffel ab der 3. Lieferung: 15 %
      { cycle: 4, unit: 1266 },
    ];
    for (const { cycle, unit } of expected) {
      const due = (await w.reload()).nextAt!;
      expect(due.getTime()).toBe(deliveryDate(start, "week", 4, cycle).getTime());
      // Zwei Tage vorher: Erinnerung (für Lieferung 2 kam sie schon, bleibt einmalig)
      await w.plan(new Date(due.getTime() - 2 * DAY));
      // Mehrere Läufe zum selben Termin buchen nur einmal
      const result = await w.plan(new Date(due.getTime() + 5 * 60 * 1000));
      await w.plan(new Date(due.getTime() + 65 * 60 * 1000));
      expect(result.charges).toHaveLength(1);
      const order = (await w.renewals()).at(-1)!;
      expect(order).toMatchObject({
        id: result.charges[0],
        status: "new",
        subscriptionCycle: cycle,
        paymentProvider: "mollie",
        subtotal: 2 * unit,
        shippingCost: 490,
        total: 2 * unit + 490,
        test: false,
      });
      expect(await w.charges()).toContain(order.id);
      // Mollie meldet „bezahlt“ – zweimal (Webhook und Abfrage des Planers), gezählt wird einmal
      await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, order.id, "paid"));
      await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, order.id, "paid"));
    }

    const contract = await w.reload();
    expect(contract.status).toBe("active");
    expect(contract.deliveries).toBe(4);
    expect(contract.nextAt!.getTime()).toBe(deliveryDate(start, "week", 4, 5).getTime());
    expect((await w.renewals()).map((o) => [o.subscriptionCycle, o.status])).toEqual([
      [2, "paid"],
      [3, "paid"],
      [4, "paid"],
    ]);
    expect((await w.cycles()).map((c) => [c.cycle, c.status])).toEqual([
      [1, "paid"],
      [2, "paid"],
      [3, "paid"],
      [4, "paid"],
    ]);
    expect(await w.stock()).toBe(42);
    const mails = await w.mails();
    expect(mails.filter((m) => m === "subscription_renewal")).toHaveLength(3);
    expect(mails.filter((m) => m === "subscription_reminder")).toHaveLength(3);
    expect(await w.events()).toEqual(["created", "renewed", "renewed", "renewed"]);
  });

  it("Erinnerung kündigt eine Preisänderung an (Staffel, Probezeit)", async () => {
    const w = await world({
      plan: { discountSteps: [{ from: 2, discount: { type: "none" } }] },
    });
    const quote = await w.inTenant((tx) => renewalQuote(tx, w.contract));
    expect(quote).toMatchObject({ delivery: 2, priceChanged: true, goods: 2980, shipping: 490 });
  });

  it("befristetes Abo endet nach der letzten Lieferung", async () => {
    const w = await world({ plan: { maxDeliveries: 2 } });
    const due = w.contract.nextAt!;
    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "paid"));
    const contract = await w.reload();
    expect(contract).toMatchObject({ status: "ended", deliveries: 2, nextAt: null });
    expect((await w.plan(new Date(due.getTime() + 60 * DAY))).charges).toEqual([]);
  });

  it("gekündigtes Abo verlängert sich nicht mehr", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    expect(await w.reload()).toMatchObject({ status: "cancelled", nextAt: null });
    const result = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    expect(result).toMatchObject({ charges: [], ended: 1 });
    expect(await w.renewals()).toEqual([]);
    expect((await w.reload()).status).toBe("ended");
  });
});

describe("Zahlung abgelehnt", () => {
  it("3 Versuche nach 1, 3 und 7 Tagen, Mails; danach storniert, Bestand zurück, pausiert", async () => {
    const w = await world();
    const due = w.contract.nextAt!;
    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    const orderId = charges[0]!;
    expect(await w.stock()).toBe(46);
    // Abbuchung legt eine Zahlung an, Mollie lehnt ab – viermal
    const charge = (n: number) =>
      w.inTenant(async (tx) => {
        await setOrderPayment(tx, orderId, { ref: `tr_fail${n}`, status: "open" });
        return applyPaymentStatus(tx, w.tenant, orderId, "failed");
      });
    for (const [n, days] of [
      [1, 1],
      [2, 3],
      [3, 7],
    ] as const) {
      expect(await charge(n)).toBeNull();
      const [order] = await w.renewals();
      expect(order).toMatchObject({ status: "new", paymentRef: null });
      expect(await w.stock()).toBe(46); // Ware bleibt reserviert
      const cycle = (await w.cycles()).at(-1)!;
      expect(cycle).toMatchObject({ status: "scheduled", attempts: n });
      expect(cycle.retryAt!.getTime()).toBe(due.getTime() + days * DAY);
      // Vor dem Termin passiert nichts, zum Termin wird neu abgebucht
      expect((await w.plan(new Date(due.getTime() + days * DAY - HOUR))).retries).toEqual([]);
      expect((await w.plan(new Date(due.getTime() + days * DAY + HOUR))).retries).toEqual([
        orderId,
      ]);
    }
    expect((await w.charges()).filter((id) => id === orderId)).toHaveLength(4);
    expect(await charge(4)).toBe("cancelled");
    const [order] = await w.renewals();
    expect(order!.status).toBe("cancelled");
    expect(await w.stock()).toBe(48);
    expect(await w.reload()).toMatchObject({ status: "paused", deliveries: 1 });
    expect((await w.cycles()).at(-1)).toMatchObject({ cycle: 2, status: "failed", attempts: 4 });
    const failedMails = await w.inTenant(async (tx) =>
      (await tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, "mail")))
        .map((j) => j.payload)
        .filter((p) => p.template === "subscription_payment_failed")
        .map((p) => p.final),
    );
    expect(failedMails).toEqual([false, false, false, true]);
    expect((await w.plan(new Date(due.getTime() + 30 * DAY))).charges).toEqual([]);
  });

  it("Einstellung „beenden“: nach dem letzten Versuch endet das Abo", async () => {
    const w = await world({ settings: { retryDays: [], afterFailure: "cancel" } });
    const { charges } = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "failed"));
    expect(await w.reload()).toMatchObject({ status: "failed", nextAt: null });
  });

  it("Zahlungslink abgebrochen zählt nicht als Fehlversuch", async () => {
    const w = await world();
    const { charges } = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    await w.inTenant(async (tx) => {
      await setOrderPayment(tx, charges[0]!, { ref: "tr_link1", status: "open" });
      await applyPaymentStatus(tx, w.tenant, charges[0]!, "canceled");
    });
    expect((await w.renewals())[0]).toMatchObject({ status: "new", paymentRef: null });
    expect((await w.cycles()).at(-1)).toMatchObject({ status: "scheduled", attempts: 0 });
  });

  it("nach einer Ablehnung selbst bezahlt: neues Mandat gilt fürs Abo", async () => {
    const w = await world();
    const due = w.contract.nextAt!;
    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    await w.inTenant(async (tx) => {
      await setOrderPayment(tx, charges[0]!, { ref: "tr_f1", status: "open" });
      await applyPaymentStatus(tx, w.tenant, charges[0]!, "failed");
      await setOrderPayment(tx, charges[0]!, { ref: "tr_first2", status: "open" });
      await applyPaymentStatus(tx, w.tenant, charges[0]!, "paid", {
        customerId: "cst_test1",
        mandateId: "mdt_neu",
      });
    });
    expect(await w.reload()).toMatchObject({
      status: "active",
      deliveries: 2,
      mollieMandateId: "mdt_neu",
    });
    expect((await w.cycles()).at(-1)).toMatchObject({ status: "paid", retryAt: null });
    expect(await w.events()).toContain("payment_method_updated");
    // Der geplante zweite Versuch entfällt
    expect((await w.plan(new Date(due.getTime() + DAY + HOUR))).retries).toEqual([]);
  });

  it("Verlängerung im Admin storniert: Lieferung fällt aus, Abo läuft zum nächsten Termin", async () => {
    const w = await world();
    const due = w.contract.nextAt!;
    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    await w.inTenant((tx) => cancelOrder(tx, w.tenant, charges[0]!));
    const contract = await w.reload();
    expect(contract.status).toBe("active");
    expect(contract.nextAt!.getTime()).toBe(
      deliveryDate(w.contract.startedAt, "week", 4, 3).getTime(),
    );
    expect((await w.cycles()).at(-1)).toMatchObject({ cycle: 2, status: "skipped" });
  });
});

describe("Lagerkontrolle", () => {
  it("überspringen (Standard): kein Bestand → Lieferung fällt aus, nächster Termin, Mails", async () => {
    const w = await world({ stock: 2 });
    const due = w.contract.nextAt!;
    const result = await w.plan(new Date(due.getTime() + HOUR));
    expect(result).toMatchObject({ charges: [], skipped: 1 });
    expect(await w.renewals()).toEqual([]);
    expect((await w.reload()).nextAt!.getTime()).toBe(
      deliveryDate(w.contract.startedAt, "week", 4, 3).getTime(),
    );
    expect((await w.cycles()).at(-1)).toMatchObject({ cycle: 2, status: "skipped" });
    expect(await w.mails()).toContain("subscription_skipped");
  });

  it("warten: täglich neu versuchen, mit Bestand bestellen; nach 7 Tagen überspringen", async () => {
    const w = await world({ stock: 2, settings: { outOfStock: "wait" } });
    const due = w.contract.nextAt!;
    expect((await w.plan(new Date(due.getTime() + HOUR))).waiting).toBe(1);
    expect(await w.mails()).toContain("subscription_stock_wait");
    // Ware kommt am zweiten Tag
    await w.inTenant((tx) =>
      bookStock(tx, w.tenant, { variantId: w.variant, quantity: 10, reason: "receipt" }),
    );
    const { charges } = await w.plan(new Date(due.getTime() + DAY + 2 * HOUR));
    expect(charges).toHaveLength(1);

    const v = await world({ stock: 2, settings: { outOfStock: "wait" } });
    const at = v.contract.nextAt!.getTime() + HOUR;
    for (let day = 0; day < 6; day++) {
      expect((await v.plan(new Date(at + day * DAY + day * HOUR))).waiting).toBe(1);
    }
    expect((await v.plan(new Date(at + 7 * DAY))).skipped).toBe(1);
    expect((await v.cycles()).at(-1)).toMatchObject({ cycle: 2, status: "skipped", attempts: 6 });
    expect((await v.mails()).filter((m) => m === "subscription_stock_wait")).toHaveLength(1);
  });

  it("Variante gelöscht: Abo endet, Kunde und Händler erfahren es", async () => {
    const w = await world();
    await w.inTenant((tx) => tx.execute(sql`delete from variants where id = ${w.variant}`));
    const result = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    expect(result.ended).toBe(1);
    expect(await w.reload()).toMatchObject({ status: "ended", nextAt: null });
    expect(await w.mails()).toContain("subscription_ended");
  });
});

describe("Rechnungsmodus", () => {
  it("Verlängerung als Vorkasse-Bestellung, Zahlungseingang von Hand zählt die Lieferung", async () => {
    const w = await world({ prepayment: true });
    expect(w.contract.paymentMode).toBe("invoice");
    const due = w.contract.nextAt!;
    const result = await w.plan(new Date(due.getTime() + HOUR));
    expect(result.charges).toEqual([]);
    expect(result.invoices).toHaveLength(1);
    expect(await w.charges()).toEqual([]);
    const [order] = await w.renewals();
    expect(order).toMatchObject({ paymentProvider: "prepayment", status: "new" });
    expect(await w.mails()).toEqual(
      expect.arrayContaining(["subscription_invoice", "order_notification"]),
    );
    // Offene Vorkasse wird nicht abgebucht
    expect(
      await w.inTenant((tx) => pendingRenewalCharges(tx, new Date(due.getTime() + 5 * DAY))),
    ).toEqual([]);
    // Zahlungserinnerung nach 7 Tagen, genau einmal
    expect((await w.plan(new Date(due.getTime() + 6 * DAY))).paymentReminders).toBe(0);
    expect((await w.plan(new Date(due.getTime() + 7 * DAY + 2 * HOUR))).paymentReminders).toBe(1);
    expect((await w.plan(new Date(due.getTime() + 9 * DAY))).paymentReminders).toBe(0);
    expect(await w.mails()).toContain("subscription_invoice_reminder");
    await w.inTenant((tx) => markOrderPaid(tx, w.tenant, order!.id));
    expect(await w.reload()).toMatchObject({ deliveries: 2, status: "active" });
  });
});

describe("Mehrere Worker", () => {
  it("zwei Planer gleichzeitig → genau eine Bestellung und eine Abbuchung", async () => {
    const w = await world();
    const at = new Date(w.contract.nextAt!.getTime() + HOUR);
    const results = await Promise.all([
      withTenant(app, w.tenant, (tx) => planRenewals(tx, w.tenant, at)),
      withTenant(app, w.tenant, (tx) => planRenewals(tx, w.tenant, at)),
      withTenant(app, w.tenant, (tx) => planRenewals(tx, w.tenant, at)),
    ]);
    expect(results.flatMap((r) => r.charges)).toHaveLength(1);
    expect(await w.renewals()).toHaveLength(1);
    expect(await w.charges()).toHaveLength(1);
    expect(await w.stock()).toBe(46);
  });

  it("viele Planer gleichzeitig, mehrere Durchgänge → nie zwei Bestellungen", async () => {
    // Eigener Pool mit genug Verbindungen, damit die Planer wirklich gleichzeitig laufen
    const many = createDb(
      process.env.TEST_DATABASE_URL ??
        "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
      { max: 10 },
    );
    try {
      for (let round = 0; round < 6; round++) {
        const w = await world();
        const at = new Date(w.contract.nextAt!.getTime() + HOUR);
        await Promise.all(
          Array.from({ length: 8 }, () =>
            withTenant(many, w.tenant, (tx) => planRenewals(tx, w.tenant, at)),
          ),
        );
        expect(await w.renewals(), `Durchgang ${round}`).toHaveLength(1);
        expect((await w.cycles()).filter((c) => c.status === "scheduled")).toHaveLength(1);
      }
    } finally {
      await many.$client.end();
    }
  });

  it("Datenbank lässt je Abo nur eine geplante Lieferung zu", async () => {
    const w = await world();
    await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    await expect(
      w.inTenant((tx) =>
        tx.insert(subscriptionCycles).values({
          tenantId: w.tenant,
          contractId: w.contract.id,
          cycle: 9,
          dueAt: w.contract.nextAt!,
        }),
      ),
    ).rejects.toThrow();
  });

  it("„bezahlt“ zweimal gleichzeitig zählt die Lieferung einmal", async () => {
    const w = await world();
    const { charges } = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    await Promise.all([
      withTenant(app, w.tenant, (tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "paid")),
      withTenant(app, w.tenant, (tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "paid")),
    ]);
    expect((await w.reload()).deliveries).toBe(2);
    expect((await w.mails()).filter((m) => m === "subscription_renewal")).toHaveLength(1);
  });
});

describe("Planer über alle Firmen", () => {
  it("findet nur Firmen mit fälligen Terminen; liegengebliebene Abbuchungen kommen wieder", async () => {
    const w = await world();
    const due = w.contract.nextAt!;
    expect(
      await subscriptionDueTenants(
        app,
        new Date(due.getTime() - 5 * DAY),
        new Date(due.getTime() - 4 * DAY),
      ),
    ).not.toContain(w.tenant);
    expect(await subscriptionDueTenants(app, due, new Date(due.getTime() + DAY))).toContain(
      w.tenant,
    );

    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    // Job verloren (z. B. Absturz): nach einer Stunde ohne Zahlung meldet der Planer die Bestellung
    await w.inTenant((tx) => tx.delete(jobs).where(eq(jobs.type, SUBSCRIPTION_CHARGE_JOB)));
    const later = new Date(due.getTime() + 3 * HOUR);
    expect(await w.inTenant((tx) => pendingRenewalCharges(tx, later))).toEqual([
      { orderId: charges[0], paymentRef: null, test: false },
    ]);
    // Nach einer Ablehnung wartet sie auf ihren Termin – der Planer bucht nicht sofort nach
    await w.inTenant(async (tx) => {
      await setOrderPayment(tx, charges[0]!, { ref: "tr_x", status: "open" });
      await applyPaymentStatus(tx, w.tenant, charges[0]!, "failed");
    });
    expect(
      await w.inTenant((tx) => pendingRenewalCharges(tx, new Date(due.getTime() + 5 * HOUR))),
    ).toEqual([]);
  });
});
