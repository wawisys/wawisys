import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { cancelOrder, markOrderPaid } from "./queries/orders.js";
import { pauseIndefinitely } from "./queries/subscription-admin.js";
import { subscriptionMetrics } from "./queries/subscription-metrics.js";
import { monthKey } from "./subscription-metrics.js";
import {
  countDemoSubscriptions,
  createDemoSubscriptions,
  createManualSubscription,
  removeDemoSubscriptions,
  paymentCalendar,
  projectDeliveries,
  stockForecast,
} from "./queries/subscription-planning.js";
import { consumePortalLink } from "./queries/subscription-portal.js";
import { jobs, orders, subscriptionContracts, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { berlinDay } from "./subscription-rules.js";

/* Abos im Admin, Teil 2b (Sprint S5): von Hand anlegen, Vorausschau, Kalender, Prognose. */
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
const world = worldFactory(app, run, created);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const USER = `merchant-${run}`;

const address = {
  name: "Max Telefon",
  street: "Am Hang 3",
  postalCode: "20095",
  city: "Hamburg",
  country: "DE",
};

beforeAll(async () => {
  await runMigrations(owner);
  await app.insert(user).values({ id: USER, name: "Händler", email: `${USER}@wawisys.test` });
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

describe("Abo von Hand anlegen", () => {
  it("Rechnung: erste Lieferung vom Planer zum Start, Zahlungseingang zählt, Storno beendet nicht", async () => {
    const w = await world();
    const planId = w.contract.sellingPlanId!;
    const start = new Date(Date.now() + 2 * DAY);
    const contract = await w.inTenant((tx) =>
      createManualSubscription(
        tx,
        w.tenant,
        {
          email: "Max@Example.com",
          address,
          variantId: w.variant,
          quantity: 3,
          planId,
          start,
          payment: "invoice",
        },
        USER,
      ),
    );
    expect(contract).toMatchObject({
      email: "max@example.com",
      status: "active",
      paymentMode: "invoice",
      deliveries: 0,
      nextAt: start,
    });
    const mails = await w.mails();
    expect(mails).toContain("subscription_welcome");

    const result = await w.plan(new Date(start.getTime() + HOUR));
    expect(result.invoices).toHaveLength(1);
    const [order] = await w.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, result.invoices[0]!)),
    );
    expect(order).toMatchObject({
      subscriptionCycle: 1,
      paymentProvider: "prepayment",
      subtotal: 3 * 1341,
    });
    await w.inTenant((tx) => markOrderPaid(tx, w.tenant, order!.id));
    const [paid] = await w.inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(paid).toMatchObject({ deliveries: 1, status: "active" });

    // Zweite Lieferung storniert: Abo läuft weiter (anders als die erste Bestellung aus der Kasse)
    const second = await w.plan(new Date(paid!.nextAt!.getTime() + HOUR));
    await w.inTenant((tx) => cancelOrder(tx, w.tenant, second.invoices[0]!));
    const [after] = await w.inTenant((tx) =>
      tx.select().from(subscriptionContracts).where(eq(subscriptionContracts.id, contract.id)),
    );
    expect(after!.status).toBe("active");
  });

  it("Link „Zahlungsart hinterlegen“ gilt 7 Tage; Plan muss zum Artikel passen", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      createManualSubscription(
        tx,
        w.tenant,
        {
          email: "link@example.com",
          address,
          variantId: w.variant,
          quantity: 1,
          planId: w.contract.sellingPlanId!,
          start: new Date(Date.now() + DAY),
          payment: "link",
        },
        USER,
      ),
    );
    const token = await w.inTenant(async (tx) => {
      const rows = await tx
        .select({ payload: jobs.payload })
        .from(jobs)
        .where(eq(jobs.type, "mail"));
      return rows.map((r) => r.payload).find((p) => p.template === "subscription_welcome")
        ?.token as string;
    });
    expect(token).toBeTruthy();
    expect(
      await w.inTenant((tx) =>
        consumePortalLink(tx, w.tenant, token, new Date(Date.now() + 6 * DAY)),
      ),
    ).toBeTruthy();

    await expect(
      w.inTenant((tx) =>
        createManualSubscription(
          tx,
          w.tenant,
          {
            email: "x@example.com",
            address,
            variantId: w.variant,
            quantity: 1,
            planId: randomUUID(),
            start: new Date(Date.now() + DAY),
            payment: "invoice",
          },
          USER,
        ),
      ),
    ).rejects.toThrow("Plan gilt nicht");
  });
});

describe("Vorausschau, Kalender, Prognose", () => {
  it("Lieferungen im Takt, Pause auf Widerruf fällt heraus, Summen je Tag, Bedarf je Variante", async () => {
    const w = await world({ stock: 3 });
    const now = new Date();
    const until = new Date(now.getTime() + 60 * DAY);
    const projected = await w.inTenant((tx) => projectDeliveries(tx, until));
    expect(projected.map((p) => [p.cycle, p.total])).toEqual([
      [2, 2 * 1341 + 490],
      [3, 2 * 1341 + 490],
    ]);

    const calendar = await w.inTenant((tx) => paymentCalendar(tx, now, until));
    expect(calendar.map((d) => d.day)).toEqual(projected.map((p) => berlinDay(p.date)));
    expect(calendar[0]!.sum).toBe(2 * 1341 + 490);
    expect(calendar[0]!.entries[0]).toMatchObject({ kind: "planned", number: w.contract.number });

    const forecast = await w.inTenant((tx) => stockForecast(tx, 60, now));
    expect(forecast.rows).toEqual([
      expect.objectContaining({ variantId: w.variant, needed: 4, deliveries: 2, stock: 1 }),
    ]);

    await w.inTenant((tx) => pauseIndefinitely(tx, w.tenant, w.contract.id, USER));
    expect(await w.inTenant((tx) => projectDeliveries(tx, until))).toEqual([]);
  });

  it("Lieferungen von morgen", async () => {
    const w = await world();
    const now = new Date(w.contract.nextAt!.getTime() - DAY);
    const forecast = await w.inTenant((tx) => stockForecast(tx, 7, now));
    expect(forecast.tomorrow).toEqual([
      expect.objectContaining({ number: w.contract.number, items: "2 × Espresso" }),
    ]);
  });
});

describe("Demo-Abos", () => {
  it("anlegen (nur im Entwurf, nur einmal, ohne Mails) und wieder entfernen", async () => {
    const w = await world({ stock: 500 });
    const stockBefore = await w.stock();
    const n = await w.inTenant((tx) => createDemoSubscriptions(tx, w.tenant, USER, 20));
    expect(n).toBe(20);
    expect(await w.inTenant((tx) => countDemoSubscriptions(tx))).toBe(20);
    await expect(
      w.inTenant((tx) => createDemoSubscriptions(tx, w.tenant, USER, 5)),
    ).rejects.toThrow("schon Demo-Abos");
    const welcome = await w.inTenant(async (tx) =>
      (await tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, "mail"))).filter(
        (j) => j.payload.template === "subscription_welcome",
      ),
    );
    expect(welcome).toEqual([]);
    const statuses = await w.inTenant((tx) =>
      tx
        .select({ status: subscriptionContracts.status, n: sql<number>`count(*)::int` })
        .from(subscriptionContracts)
        .where(sql`${subscriptionContracts.email} like 'demo-abo-%'`)
        .groupBy(subscriptionContracts.status),
    );
    expect(Object.fromEntries(statuses.map((s) => [s.status, s.n]))).toEqual({
      active: 17,
      paused: 2,
      ended: 1,
    });

    // Kennzahlen (S9): 20 Demo-Abos + das echte; MRR und Prognose aus den laufenden
    const metrics = await w.inTenant((tx) => subscriptionMetrics(tx));
    expect(metrics.running).toBe(20);
    expect(metrics.paused).toBe(2);
    expect(metrics.mrr).toBeGreaterThan(0);
    expect(metrics.forecast30).toBeGreaterThan(0);
    expect(metrics.forecast90).toBeGreaterThanOrEqual(metrics.forecast30);
    expect(metrics.months).toHaveLength(12);
    // Demo-Abos beginnen in den nächsten 30 Tagen – zum Monatsende fallen manche in den nächsten
    // Monat; gezählt wird im Monat des Beginns
    const starts = await w.inTenant((tx) =>
      tx.select({ startedAt: subscriptionContracts.startedAt }).from(subscriptionContracts),
    );
    const thisMonth = starts.filter((c) => monthKey(c.startedAt) === monthKey(new Date())).length;
    expect(starts).toHaveLength(21);
    expect(metrics.months.at(-1)!.started).toBe(thisMonth);
    expect(metrics.months.at(-1)!.stopped).toBe(1);
    expect(metrics.cohorts[0]).toMatchObject({ size: thisMonth });

    // Der Planer legt Test-Bestellungen an und bucht Bestand
    const result = await w.plan(new Date(Date.now() + 40 * DAY));
    expect(result.invoices.length).toBeGreaterThan(0);
    const [demoOrder] = await w.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, result.invoices[0]!)),
    );
    expect(demoOrder!.test).toBe(true);
    expect(await w.stock()).toBeLessThan(stockBefore);

    expect(await w.inTenant((tx) => removeDemoSubscriptions(tx, w.tenant))).toBe(20);
    expect(await w.inTenant((tx) => countDemoSubscriptions(tx))).toBe(0);
    // Testbestellung bleibt storniert stehen, Bestand ist per Gegenbuchung zurück
    const [after] = await w.inTenant((tx) =>
      tx.select().from(orders).where(eq(orders.id, demoOrder!.id)),
    );
    expect(after).toMatchObject({ status: "cancelled", subscriptionContractId: null });
    // Zurück bis auf die Verlängerung des echten Abos (2 Stück), die im selben Lauf entstand
    const real = (await w.renewals()).reduce((n, o) => n + (o.status === "cancelled" ? 0 : 2), 0);
    expect(await w.stock()).toBe(stockBefore - real);
    const queued = await w.inTenant((tx) =>
      tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(sql`${jobs.status} = 'queued' and ${jobs.payload}->>'orderId' = ${demoOrder!.id}`),
    );
    expect(queued).toEqual([]);
    // Das echte Abo der Welt bleibt
    expect((await w.reload()).status).toBe("active");
  });

  it("nicht im geöffneten Shop", async () => {
    const w = await world();
    await w.inTenant((tx) => tx.execute(sql`update shops set status = 'live'`));
    await expect(
      w.inTenant((tx) => createDemoSubscriptions(tx, w.tenant, USER, 5)),
    ).rejects.toThrow("Entwurf");
  });
});
