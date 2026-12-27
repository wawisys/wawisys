import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  applyPaypalState,
  BillingError,
  createPendingSubscription,
  discardPendingSubscription,
  setSubscriptionPaypalId,
  subscriptionTenant,
  subscriptionValid,
  tenantBilling,
} from "./queries/billing.js";
import { createTenant } from "./queries/tenants.js";
import { companyProfiles, subscriptions, tenants, user } from "./schema/index.js";

/* Abos (Phase T) gegen wawisys_test, als App-Rolle. */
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
let userA = "";

async function newUser(name: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name, email: `${name}-${run}@wawisys.test` });
  return id;
}

beforeAll(async () => {
  await runMigrations(owner);
  userA = await newUser("abo-a");
  tenantA = await createTenant(app, {
    ownerUserId: userA,
    companyName: "Abo A",
    slug: `abo-a-${run}`,
  });
  tenantB = await createTenant(app, {
    ownerUserId: await newUser("abo-b"),
    companyName: "Abo B",
    slug: `abo-b-${run}`,
  });
  // Ein Tarif braucht die Anschrift der Firma (T3)
  for (const t of [tenantA, tenantB]) {
    await withTenant(app, t, (tx) =>
      tx
        .update(companyProfiles)
        .set({ street: "Teststraße 1", postalCode: "20095", city: "Hamburg" }),
    );
  }
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Abos", () => {
  it("Abschluss: vorbereitet, bei PayPal bestätigt, nur für die eigene Firma sichtbar", async () => {
    const row = await withTenant(app, tenantA, (tx) =>
      createPendingSubscription(tx, tenantA, { plan: "shop", billing: "yearly", userId: userA }),
    );
    expect(row).toMatchObject({ status: "pending", netCents: 10000 });
    await withTenant(app, tenantA, (tx) => setSubscriptionPaypalId(tx, row.id, `I-A-${run}`));

    // Vor der Bestätigung gilt nichts
    expect((await withTenant(app, tenantA, (tx) => tenantBilling(tx))).current).toBeNull();

    const nextYear = new Date(Date.now() + 365 * 86_400_000);
    await withTenant(app, tenantA, (tx) =>
      applyPaypalState(tx, row.id, { status: "ACTIVE", nextBilling: nextYear }),
    );
    const billingA = await withTenant(app, tenantA, (tx) => tenantBilling(tx));
    expect(billingA.current?.plan).toBe("shop");
    expect((await withTenant(app, tenantB, (tx) => tenantBilling(tx))).history).toHaveLength(0);
  });

  it("„+ KI“ ist noch nicht buchbar, die Datenbank kennt nur 0/4/8/12 Läufe", async () => {
    await expect(
      withTenant(app, tenantB, (tx) =>
        createPendingSubscription(tx, tenantB, {
          plan: "shop",
          billing: "monthly",
          aiRuns: 8,
          userId: userA,
        }),
      ),
    ).rejects.toThrow(/kommt bald/);
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx
          .update(subscriptions)
          .set({ aiRuns: 5 as never })
          .where(eq(subscriptions.tenantId, tenantA)),
      ),
    ).rejects.toThrow();
  });

  it("Webhook findet die Firma zur PayPal-Kennung, sonst nichts", async () => {
    expect(await subscriptionTenant(app, `I-A-${run}`)).toBe(tenantA);
    expect(await subscriptionTenant(app, "I-UNBEKANNT")).toBeNull();
  });

  it("kein zweites Abo im selben Tarif, solange eins läuft", async () => {
    await expect(
      withTenant(app, tenantA, (tx) =>
        createPendingSubscription(tx, tenantA, { plan: "shop", billing: "yearly", userId: userA }),
      ),
    ).rejects.toThrow(BillingError);
  });

  it("gekündigt gilt bis zum Ende des bezahlten Zeitraums", async () => {
    const [row] = await withTenant(app, tenantA, (tx) =>
      tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.paypalId, `I-A-${run}`)),
    );
    const cancelled = await withTenant(app, tenantA, (tx) =>
      applyPaypalState(tx, row!.id, { status: "CANCELLED", nextBilling: null }),
    );
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.paidUntil).toEqual(row!.paidUntil);
    expect(cancelled.cancelledAt).not.toBeNull();
    expect(subscriptionValid(cancelled)).toBe(true);
    expect(subscriptionValid(cancelled, new Date(Date.now() + 400 * 86_400_000))).toBe(false);
    // Ein neues Abo im selben Tarif setzt es fort – erst ab dem Ende des bezahlten Zeitraums,
    // sonst würde für dieselbe Zeit doppelt abgebucht (T2)
    const next = await withTenant(app, tenantA, (tx) =>
      createPendingSubscription(tx, tenantA, { plan: "shop", billing: "yearly", userId: userA }),
    );
    expect(next.startsAt).toEqual(row!.paidUntil);
    expect(next.replacesId).toBe(row!.id);
    await withTenant(app, tenantA, (tx) => discardPendingSubscription(tx, next.id));
  });

  it("offene Zahlung: 30 Tage Frist", () => {
    const failed = new Date("2026-11-01T00:00:00Z");
    const row = {
      status: "suspended" as const,
      paidUntil: null,
      paymentFailedAt: failed,
      reversedAt: null,
    };
    expect(subscriptionValid(row, new Date("2026-11-30T00:00:00Z"))).toBe(true);
    expect(subscriptionValid(row, new Date("2026-12-01T00:00:00Z"))).toBe(false);
  });

  it("Rückbuchung: sofort ungültig, ohne Frist; neue Zahlung hebt es auf", async () => {
    const active = {
      status: "active" as const,
      paidUntil: new Date(Date.now() + 86_400_000),
      paymentFailedAt: null,
      reversedAt: new Date(),
    };
    expect(subscriptionValid(active)).toBe(false);
    const [row] = await withTenant(app, tenantA, (tx) =>
      tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.paypalId, `I-A-${run}`)),
    );
    const reversed = await withTenant(app, tenantA, (tx) =>
      applyPaypalState(tx, row!.id, { status: "CANCELLED", nextBilling: null, reversed: true }),
    );
    expect(reversed.reversedAt).not.toBeNull();
    expect(subscriptionValid(reversed)).toBe(false);
    // Unbekannt (Abfrage fehlgeschlagen) ändert nichts, eine durchgegangene Zahlung hebt es auf
    const unknown = await withTenant(app, tenantA, (tx) =>
      applyPaypalState(tx, row!.id, { status: "CANCELLED", nextBilling: null, reversed: null }),
    );
    expect(unknown.reversedAt).toEqual(reversed.reversedAt);
    const paid = await withTenant(app, tenantA, (tx) =>
      applyPaypalState(tx, row!.id, { status: "CANCELLED", nextBilling: null, reversed: false }),
    );
    expect(paid.reversedAt).toBeNull();
  });

  it("abgebrochener Besuch bei PayPal hinterlässt nichts", async () => {
    const row = await withTenant(app, tenantB, (tx) =>
      createPendingSubscription(tx, tenantB, { plan: "start", billing: "monthly", userId: userA }),
    );
    await withTenant(app, tenantB, (tx) => discardPendingSubscription(tx, row.id));
    const rows = await withTenant(app, tenantB, (tx) => tx.select().from(subscriptions));
    expect(rows).toHaveLength(0);
  });

  it("interne Firmen (Demo, nordfaden) brauchen kein Abo", async () => {
    await owner.update(tenants).set({ plan: "internal" }).where(eq(tenants.id, tenantB));
    await expect(
      withTenant(app, tenantB, (tx) =>
        createPendingSubscription(tx, tenantB, { plan: "shop", billing: "monthly", userId: userA }),
      ),
    ).rejects.toThrow("kostenlos");
    expect((await withTenant(app, tenantB, (tx) => tenantBilling(tx))).internal).toBe(true);
  });
});
