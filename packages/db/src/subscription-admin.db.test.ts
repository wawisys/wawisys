import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { applyPaymentStatus, listOrders } from "./queries/orders.js";
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
} from "./queries/selling-plans.js";
import {
  applyBulk,
  cancelByMerchant,
  enqueueBulk,
  previewBulk,
  PRICE_NOTICE_DAYS,
  setLinePrice,
  subscriptionsForCustomer,
  subscriptionStatusByCustomer,
  decideCancellation,
  getSubscriptionDetail,
  listSubscriptions,
  pauseIndefinitely,
  renewNow,
  resendSubscriptionConfirmation,
  resumeSubscription,
  subscriptionStats,
} from "./queries/subscription-admin.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import { skipNextDelivery } from "./queries/subscription-portal.js";
import { jobs, subscriptionEvents, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/* Abos im Admin (Sprint S5 Schritt 1): Liste, Kennzahlen, Aktionen des Händlers. */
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

beforeAll(async () => {
  await runMigrations(owner);
  // Händler als echter Benutzer – Jobs und Verlauf verweisen auf ihn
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

describe("Liste und Kennzahlen", () => {
  it("Suche nach Nummer, Adresse, Artikel; Filter Status und Termin; Abo-Bestellungen", async () => {
    const w = await world();
    const find = (filter: Parameters<typeof listSubscriptions>[1]) =>
      w.inTenant((tx) => listSubscriptions(tx, filter));
    expect((await find({})).map((r) => r.number)).toEqual([w.contract.number]);
    expect(await find({ q: String(w.contract.number) })).toHaveLength(1);
    expect(await find({ q: "ABO-RENEW" })).toHaveLength(1); // E-Mail, ohne Groß/klein
    expect(await find({ q: "espresso" })).toHaveLength(1);
    expect(await find({ q: "Erika" })).toHaveLength(1);
    expect(await find({ q: "gibtsnicht" })).toHaveLength(0);
    expect(await find({ status: "paused" })).toHaveLength(0);
    expect(await find({ dueWithinDays: 7 })).toHaveLength(0);
    expect(await find({ dueWithinDays: 30 })).toHaveLength(1);
    const [row] = await find({});
    expect(row).toMatchObject({ planName: "Alle 4 Wochen", items: "2 × Espresso", deliveries: 1 });

    const stats = await w.inTenant((tx) => subscriptionStats(tx));
    expect(stats).toMatchObject({ active: 1, paused: 0, review: 0 });
    expect(stats.revenue30).toBe(2 * 1341 + 490);

    const orders = await w.inTenant((tx) => listOrders(tx, { subscription: true }));
    expect(orders.map((o) => [o.id, o.subscription])).toEqual([[w.first.id, true]]);
  });
});

describe("Aktionen des Händlers", () => {
  it("auf Widerruf pausieren, dann fortsetzen: neuer Takt ab dem gewählten Tag", async () => {
    const w = await world();
    await w.inTenant((tx) => pauseIndefinitely(tx, w.tenant, w.contract.id, USER));
    expect(await w.reload()).toMatchObject({ status: "paused", pausedUntil: null });
    // Der Planer lässt ein Abo auf Widerruf in Ruhe
    expect((await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR))).charges).toEqual([]);
    const next = new Date(Date.now() + 10 * DAY);
    await w.inTenant((tx) => resumeSubscription(tx, w.tenant, w.contract.id, USER, next));
    expect(await w.reload()).toMatchObject({ status: "active", nextAt: next });
    const events = await w.inTenant((tx) =>
      tx.select().from(subscriptionEvents).where(eq(subscriptionEvents.contractId, w.contract.id)),
    );
    expect(events.filter((e) => e.actor === "merchant").map((e) => [e.type, e.userId])).toEqual([
      ["paused", USER],
      ["resumed", USER],
    ]);
  });

  it("Kundenaktion durch den Händler: auch wenn Kunden sie nicht dürfen, Verlauf „Händler“", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      saveSubscriptionSettings(tx, w.tenant, {
        ...DEFAULT_SUBSCRIPTION_SETTINGS,
        enabled: true,
        customerActions: [],
      }),
    );
    await w.inTenant((tx) =>
      skipNextDelivery(tx, w.tenant, w.contract.email, w.contract.number, new Date(), {
        by: "merchant",
        userId: USER,
      }),
    );
    const detail = await w.inTenant((tx) => getSubscriptionDetail(tx, w.contract.id));
    expect(detail!.events[0]).toMatchObject({ type: "skipped", actor: "merchant", userId: USER });
    expect(detail!.cycles.map((c) => [c.cycle, c.status])).toEqual([
      [2, "skipped"],
      [1, "paid"],
    ]);
  });

  it("kündigen zum nächsten Termin mit schon bestellter Lieferung – und sofort", async () => {
    const w = await world();
    const { charges } = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    await w.inTenant((tx) =>
      cancelByMerchant(tx, w.tenant, w.contract.id, USER, "next", "Sortiment eingestellt"),
    );
    expect(await w.reload()).toMatchObject({ status: "cancelled", endsAfterDelivery: 2 });
    await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "paid"));
    expect(await w.reload()).toMatchObject({ status: "ended", deliveries: 2, nextAt: null });

    const v = await world();
    await v.inTenant((tx) => cancelByMerchant(tx, v.tenant, v.contract.id, USER, "now", ""));
    expect(await v.reload()).toMatchObject({ status: "ended", nextAt: null });
    expect(await v.mails()).toContain("subscription_ended");
  });

  it("Kündigung prüfen: außerordentlich übernehmen endet sofort; ablehnen braucht Grund", async () => {
    const w = await world();
    const { cancellation } = await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "extraordinary",
        reason: "Umzug ins Ausland",
        effectiveDate: null,
      }),
    );
    expect(cancellation.applied).toBe(false);
    expect((await w.inTenant((tx) => listSubscriptions(tx, { review: true }))).length).toBe(1);
    await expect(
      w.inTenant((tx) => decideCancellation(tx, w.tenant, cancellation.id, USER, "rejected", "")),
    ).rejects.toThrow("Grund");
    await w.inTenant((tx) =>
      decideCancellation(tx, w.tenant, cancellation.id, USER, "accepted", ""),
    );
    expect(await w.reload()).toMatchObject({ status: "cancelled", nextAt: null });
    expect((await w.inTenant((tx) => listSubscriptions(tx, { review: true }))).length).toBe(0);
    expect(await w.mails()).toContain("subscription_cancellation_decided");
    await expect(
      w.inTenant((tx) => decideCancellation(tx, w.tenant, cancellation.id, USER, "accepted", "")),
    ).rejects.toThrow("schon erledigt");
  });

  it("Verlängerung jetzt auslösen: Bestellung und Abbuchung sofort, Takt ab heute", async () => {
    const w = await world();
    const now = new Date();
    const result = await w.inTenant((tx) => renewNow(tx, w.tenant, w.contract.id, USER, now));
    expect(result.charges).toHaveLength(1);
    expect((await w.renewals())[0]).toMatchObject({ subscriptionCycle: 2, status: "new" });
    expect(await w.reload()).toMatchObject({ anchorCycle: 2 });
    // Zweimal geht nicht, solange die Lieferung offen ist
    await expect(
      w.inTenant((tx) => renewNow(tx, w.tenant, w.contract.id, USER, now)),
    ).rejects.toThrow("schon bestellt");
  });

  it("Bestätigung erneut senden", async () => {
    const w = await world();
    const before = (await w.mails()).filter((m) => m === "order_confirmation").length;
    await w.inTenant((tx) => resendSubscriptionConfirmation(tx, w.tenant, w.contract.id, USER));
    expect((await w.mails()).filter((m) => m === "order_confirmation").length).toBe(before + 1);
    const queued = await w.inTenant((tx) =>
      tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, "mail")),
    );
    expect(queued.at(-1)!.payload).toMatchObject({
      template: "order_confirmation",
      orderId: w.first.id,
    });
  });
});

describe("Preis und Massenaktionen (Schritt 2)", () => {
  const lineOf = async (w: Awaited<ReturnType<typeof world>>) =>
    (await w.inTenant((tx) => getSubscriptionDetail(tx, w.contract.id)))!.lines[0]!;

  it("Preis senken gilt sofort; erhöhen erst ab der ersten Lieferung 4 Wochen nach der Mail", async () => {
    const w = await world();
    const line = await lineOf(w);
    const now = new Date();
    expect(
      await w.inTenant((tx) => setLinePrice(tx, w.tenant, w.contract.id, line.id, 1290, USER, now)),
    ).toBe("lowered");
    expect((await lineOf(w)).basePrice).toBe(1290);

    expect(
      await w.inTenant((tx) => setLinePrice(tx, w.tenant, w.contract.id, line.id, 1990, USER, now)),
    ).toBe("announced");
    const announced = await lineOf(w);
    expect(announced).toMatchObject({ basePrice: 1290, pendingPrice: 1990 });
    expect(announced.pendingFrom!.getTime()).toBe(now.getTime() + PRICE_NOTICE_DAYS * DAY);
    expect(await w.mails()).toContain("subscription_price_notice");

    // Nächste Lieferung (in 4 Wochen, kurz vor dem Stichtag) noch zum alten Preis
    const first = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    const [o2] = await w.renewals();
    expect(o2!.subtotal).toBe(2 * 1161); // 1290 − 10 %
    await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, first.charges[0]!, "paid"));
    // Die übernächste liegt nach dem Stichtag: neuer Preis, und er wird zum Grundpreis
    const next = (await w.reload()).nextAt!;
    const second = await w.plan(new Date(next.getTime() + HOUR));
    const o3 = (await w.renewals()).find((o) => o.id === second.charges[0]);
    expect(o3!.subtotal).toBe(2 * 1791); // 1990 − 10 %
    expect(await lineOf(w)).toMatchObject({ basePrice: 1990, pendingPrice: null });
  });

  it("Massenaktion verschieben: Vorschau nennt neue Termine und Ausnahmen, danach angewendet", async () => {
    const a = await world();
    const ids = [a.contract.id];
    const preview = await a.inTenant((tx) => previewBulk(tx, ids, { action: "shift", days: 7 }));
    expect(preview).toEqual([
      expect.objectContaining({ id: a.contract.id, ok: true, note: expect.stringContaining("→") }),
    ]);
    const jobId = await a.inTenant((tx) =>
      enqueueBulk(tx, a.tenant, ids, { action: "shift", days: 7 }, USER),
    );
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/);
    await a.inTenant((tx) =>
      applyBulk(tx, a.tenant, a.contract.id, { action: "shift", days: 7 }, USER),
    );
    expect((await a.reload()).nextAt!.getTime()).toBe(a.contract.nextAt!.getTime() + 7 * DAY);

    // Bestellte Lieferung: Vorschau überspringt mit Grund
    await a.plan(new Date((await a.reload()).nextAt!.getTime() + HOUR));
    const again = await a.inTenant((tx) => previewBulk(tx, ids, { action: "shift", days: 7 }));
    expect(again[0]).toMatchObject({ ok: false, note: "nächste Lieferung schon bestellt" });
  });

  it("Preis-Sync: Artikel teurer geworden → angekündigt, nicht sofort", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      tx.execute(sql`update variants set price_gross = 1690 where id = ${w.variant}`),
    );
    const preview = await w.inTenant((tx) =>
      previewBulk(tx, [w.contract.id], { action: "priceSync" }),
    );
    expect(preview[0]!.note).toContain("angekündigt");
    await w.inTenant((tx) => applyBulk(tx, w.tenant, w.contract.id, { action: "priceSync" }, USER));
    expect(await lineOf(w)).toMatchObject({ basePrice: 1490, pendingPrice: 1690 });
  });
});

describe("Abos am Kunden", () => {
  it("Kundenseite findet die Abos (Kunde und gleiche E-Mail), Liste den besten Status", async () => {
    const w = await world();
    const contract = await w.reload();
    expect(contract.customerId).toBeTruthy();
    const rows = await w.inTenant((tx) =>
      subscriptionsForCustomer(tx, { id: contract.customerId!, email: contract.email }),
    );
    expect(rows.map((r) => [r.number, r.status, r.customerId])).toEqual([
      [contract.number, "active", contract.customerId],
    ]);
    const status = await w.inTenant((tx) =>
      subscriptionStatusByCustomer(tx, [contract.customerId!]),
    );
    expect(status.get(contract.customerId!)).toBe("active");
    const orders = await w.inTenant((tx) => listOrders(tx, { customerId: contract.customerId! }));
    expect(orders.map((o) => o.id)).toEqual([w.first.id]);
  });
});
