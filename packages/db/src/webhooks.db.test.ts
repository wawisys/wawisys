import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { claimJob } from "./queries/jobs.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import {
  createWebhookEndpoint,
  enqueueWebhookRetry,
  WEBHOOK_JOB,
  type WebhookPayload,
} from "./queries/webhooks.js";
import { jobs, tenants, user } from "./schema/index.js";

/* Webhook-Outbox gegen wawisys_test, als App-Rolle. */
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
let variantA = "";
let endpointA = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const webhookJobs = (tenantId: string) =>
  owner
    .select()
    .from(jobs)
    .where(and(eq(jobs.tenantId, tenantId), eq(jobs.type, WEBHOOK_JOB)));

beforeAll(async () => {
  await runMigrations(owner);
  // Alte Webhook-Jobs anderer Läufe stören claimJob nicht: dieser Test holt nur eigene ab
  tenantA = await makeTenant("wh-a");
  tenantB = await makeTenant("wh-b");
  variantA = await withTenant(app, tenantA, async (tx) => {
    const id = await saveProduct(tx, tenantA, {
      title: "Webhook-Test",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `WH-${run}`, ean: null, priceGross: 100, taxRate: 19 }],
    });
    return (await getProduct(tx, id))!.variants[0]!.id;
  });
  endpointA = await withTenant(
    app,
    tenantA,
    async (tx) =>
      (
        await createWebhookEndpoint(tx, tenantA, {
          url: "https://example.com/hook",
          events: ["stock.changed"],
          secretEncrypted: "x",
        })
      ).id,
  );
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Webhook-Outbox", () => {
  it("Buchung reiht genau eine Meldung für das abonnierte Ereignis ein", async () => {
    await withTenant(app, tenantA, (tx) =>
      bookStock(tx, tenantA, { variantId: variantA, quantity: 5, reason: "receipt" }),
    );
    const queued = await webhookJobs(tenantA);
    expect(queued).toHaveLength(1);
    const payload = queued[0]!.payload as unknown as WebhookPayload;
    expect(payload).toMatchObject({
      endpointId: endpointA,
      attempt: 1,
      event: {
        type: "stock.changed",
        data: { variant_id: variantA, sku: `WH-${run}`, quantity: 5, on_hand: 5 },
      },
    });
  });

  it("nicht abonnierte Ereignisse und zurückgerollte Änderungen erzeugen nichts", async () => {
    const before = (await webhookJobs(tenantA)).length;
    // product.updated ist nicht abonniert
    await withTenant(app, tenantA, async (tx) => {
      const p = (await getProduct(
        tx,
        (
          await tx.execute<{ product_id: string }>(
            sql`select product_id from variants where id = ${variantA}`,
          )
        )[0]!.product_id,
      ))!;
      await saveProduct(tx, tenantA, {
        ...p,
        categoryId: p.categoryId,
        variants: p.variants.map((v) => ({ ...v })),
      });
    });
    // Rollback: Buchung und Meldung verschwinden gemeinsam
    await expect(
      withTenant(app, tenantA, async (tx) => {
        await bookStock(tx, tenantA, { variantId: variantA, quantity: 1, reason: "receipt" });
        throw new Error("Abbruch");
      }),
    ).rejects.toThrow("Abbruch");
    expect((await webhookJobs(tenantA)).length).toBe(before);
  });

  it("andere Tenants lösen keine Meldungen an fremde Ziele aus", async () => {
    await withTenant(app, tenantB, async (tx) => {
      const id = await saveProduct(tx, tenantB, {
        title: "B",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku: `WHB-${run}`, ean: null, priceGross: 1, taxRate: 19 }],
      });
      const v = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenantB, { variantId: v, quantity: 2, reason: "receipt" });
    });
    expect(await webhookJobs(tenantB)).toHaveLength(0);
  });

  it("Wiederholung mit Verzögerung wird erst danach abgeholt", async () => {
    // Bestehende Jobs dieses Tenants erledigen, damit claimJob nur die Wiederholung sieht
    await owner.update(jobs).set({ status: "done" }).where(eq(jobs.tenantId, tenantA));
    const payload: WebhookPayload = {
      endpointId: endpointA,
      attempt: 1,
      event: { id: "e1", type: "stock.changed", createdAt: "", data: {} },
    };
    await withTenant(app, tenantA, (tx) => enqueueWebhookRetry(tx, tenantA, payload, 3600));
    const claimed = await claimJob(app, [WEBHOOK_JOB]);
    expect(claimed?.tenantId === tenantA).toBe(false);
    const [retry] = await owner
      .select()
      .from(jobs)
      .where(and(eq(jobs.tenantId, tenantA), eq(jobs.status, "queued")));
    expect((retry!.payload as unknown as WebhookPayload).attempt).toBe(2);
    expect(retry!.runAfter.getTime()).toBeGreaterThan(Date.now() + 3500 * 1000);
  });
});
