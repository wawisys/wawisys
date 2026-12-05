import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { pauseIndefinitely, cancelByMerchant } from "./queries/subscription-admin.js";
import { pauseSubscription } from "./queries/subscription-portal.js";
import {
  listSubscriptionsJson,
  personBehindToken,
  subscriptionWebhookType,
} from "./queries/subscription-events.js";
import { createWebhookEndpoint } from "./queries/webhooks.js";
import { apiKeys, jobs, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/* Abo-Schnittstellen (S9, Schritt 3): Webhooks aus dem Verlauf, API-Liste, Person hinter dem Schlüssel */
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

describe("Abo-Webhooks und API", () => {
  it("Verlauf → Webhook nur für abonnierte Ziele, mit Abo-Daten", async () => {
    const w = await world();
    const webhookJobs = () =>
      w.inTenant(async (tx) =>
        (await tx.select().from(jobs).where(eq(jobs.type, "webhook"))).map(
          (j) => (j.payload as { event: { type: string; data: Record<string, unknown> } }).event,
        ),
      );
    // Ohne Ziel: nichts eingereiht
    await w.inTenant((tx) => pauseIndefinitely(tx, w.tenant, w.contract.id, USER));
    expect(await webhookJobs()).toEqual([]);

    await w.inTenant((tx) =>
      createWebhookEndpoint(tx, w.tenant, {
        url: "https://example.com/hook",
        events: ["subscription.cancelled"],
        secretEncrypted: "x",
      }),
    );
    await w.inTenant((tx) => cancelByMerchant(tx, w.tenant, w.contract.id, USER, "now", "Test"));
    const events = await webhookJobs();
    expect(events.map((e) => e.type)).toEqual(["subscription.cancelled"]);
    const data = events[0]!.data as {
      subscription: { number: number; status: string; lines: unknown[] };
      change: { type: string; actor: string };
    };
    expect(data.subscription.number).toBe(w.contract.number);
    expect(data.subscription.lines).toHaveLength(1);
    expect(data.change).toMatchObject({ type: "cancelled", actor: "merchant" });

    expect(subscriptionWebhookType("created")).toBe("subscription.created");
    expect(subscriptionWebhookType("skipped")).toBe("subscription.updated");
    expect(subscriptionWebhookType("waiting_for_stock")).toBeNull();
  });

  it("API-Liste mit Filter; Person hinter Schlüssel und unbekanntem Token", async () => {
    const w = await world();
    const all = await w.inTenant((tx) => listSubscriptionsJson(tx, { limit: 10, offset: 0 }));
    expect(all.map((s) => s.number)).toEqual([w.contract.number]);
    expect(all[0]).toMatchObject({ status: "active", plan: { interval_unit: "week" } });
    expect(
      await w.inTenant((tx) =>
        listSubscriptionsJson(tx, { status: "paused", limit: 10, offset: 0 }),
      ),
    ).toEqual([]);

    const [key] = await w.inTenant((tx) =>
      tx
        .insert(apiKeys)
        .values({
          tenantId: w.tenant,
          name: "Test",
          prefix: "wws_test",
          hash: `hash-${randomUUID()}`,
          scopes: ["subscriptions:write"],
          createdBy: USER,
        })
        .returning(),
    );
    expect(await w.inTenant((tx) => personBehindToken(tx, `api:${key!.id}`))).toBe(USER);
    expect(await w.inTenant((tx) => personBehindToken(tx, `api:${randomUUID()}`))).toBeNull();
    expect(await w.inTenant((tx) => personBehindToken(tx, "oauth:gibt-es-nicht"))).toBeNull();
  });

  it("Pause zieht die nächste Lieferung nie vor", async () => {
    const w = await world();
    const now = new Date();
    const next = w.contract.nextAt!;
    const before = new Date(Math.max(next.getTime() - DAY, now.getTime() + 2 * DAY));
    if (before < next) {
      await expect(
        w.inTenant((tx) =>
          pauseSubscription(tx, w.tenant, w.contract.email, w.contract.number, before, now),
        ),
      ).rejects.toThrow("ohnehin erst am");
    }
    await w.inTenant((tx) =>
      pauseSubscription(
        tx,
        w.tenant,
        w.contract.email,
        w.contract.number,
        new Date(next.getTime() + 7 * DAY),
        now,
      ),
    );
    expect((await w.reload()).status).toBe("paused");
  });
});
