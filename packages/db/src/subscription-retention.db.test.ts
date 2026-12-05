import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  createSellingPlan,
  getCancelReasons,
  saveCancelReasons,
  setPlanAssignments,
} from "./queries/selling-plans.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import {
  acceptRetentionOffer,
  cancelChoices,
  cancelFromPortal,
  PortalError,
} from "./queries/subscription-portal.js";
import { renewalQuote } from "./queries/subscription-renewals.js";
import {
  subscriptionCancellations,
  subscriptionEvents,
  tenants,
  user,
  variants,
} from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { DEFAULT_CANCEL_REASONS } from "./subscription-rules.js";

/* Kündigung mit Grund und Rückhalteangebot (Sprint S6). */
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
const DAY = 24 * 60 * 60 * 1000;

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

type World = Awaited<ReturnType<typeof world>>;

/** Zweiter Plan „Alle 8 Wochen“ für denselben Artikel */
async function slowerPlan(w: World): Promise<string> {
  return w.inTenant(async (tx) => {
    const [v] = await tx.select().from(variants).where(eq(variants.id, w.variant));
    const id = await createSellingPlan(tx, w.tenant, {
      name: "Alle 8 Wochen",
      active: true,
      intervalUnit: "week",
      intervalCount: 8,
      discount: { type: "percent", value: 10 },
      discountSteps: [],
      minDeliveries: null,
      maxDeliveries: null,
      setupFee: 0,
      minOrderValue: null,
      shipping: "normal",
    });
    await setPlanAssignments(tx, w.tenant, id, {
      productIds: [v!.productId],
      variantIds: [],
      categoryIds: [],
    });
    return id;
  });
}

const choices = (w: World) => w.inTenant(async (tx) => cancelChoices(tx, await w.reload(), false));

const eventDetails = (w: World, type: string) =>
  w.inTenant(async (tx) =>
    (
      await tx
        .select({ details: subscriptionEvents.details })
        .from(subscriptionEvents)
        .where(eq(subscriptionEvents.type, type))
    ).map((e) => e.details),
  );

describe("Kündigungsgründe mit Angebot", () => {
  it("„Zu viel Ware“ → „Alle 8 Wochen“ angenommen: Abo läuft im neuen Takt weiter", async () => {
    const w = await world();
    const before = await choices(w);
    // Ohne längeren Plan gibt es kein Intervall-Angebot
    expect(before.find((c) => c.id === "too_much")!.offer).toBeNull();
    expect(before.map((c) => c.id)).toEqual([...DEFAULT_CANCEL_REASONS.map((r) => r.id), "other"]);

    const planId = await slowerPlan(w);
    const offer = (await choices(w)).find((c) => c.id === "too_much")!.offer!;
    expect(offer.type).toBe("interval");
    expect(offer.plans.map((p) => p.name)).toEqual(["Alle 8 Wochen"]);

    const notice = await w.inTenant((tx) =>
      acceptRetentionOffer(tx, w.tenant, w.contract.email, w.contract.number, "too_much", planId),
    );
    expect(notice).toContain("alle 8 Wochen");
    const after = await w.reload();
    expect(after).toMatchObject({ status: "active", sellingPlanId: planId });
    expect(after.terms.intervalCount).toBe(8);
    expect(await w.events()).toEqual(
      expect.arrayContaining(["retention_accepted", "interval_changed"]),
    );
    expect(await eventDetails(w, "retention_accepted")).toEqual([
      expect.objectContaining({ reason: "too_much", offer: { type: "interval" } }),
    ]);
    // Ein Angebot je Jahr: danach geht es ohne Angebot direkt zur Kündigung
    expect((await choices(w)).every((c) => c.offer === null)).toBe(true);
  });

  it("Rabatt gilt zusätzlich für die nächsten 3 Lieferungen, danach wieder der Abo-Preis", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      acceptRetentionOffer(
        tx,
        w.tenant,
        w.contract.email,
        w.contract.number,
        "too_expensive",
        null,
      ),
    );
    const contract = await w.reload();
    expect(contract.retentionDiscount).toEqual({ percent: 15, fromDelivery: 2, toDelivery: 4 });
    const price = (n: number) =>
      w.inTenant(async (tx) => (await renewalQuote(tx, contract, n)).lines[0]!.unitPrice);
    // 14,90 € − 10 % Abo-Rabatt = 13,41 €, davon 15 % = 11,40 €
    expect(await price(2)).toBe(1140);
    expect(await price(4)).toBe(1140);
    expect(await price(5)).toBe(1341);
    // Die Verlängerung aus dem Planer trägt den Rabatt
    await w.plan(new Date(contract.nextAt!.getTime() + 60 * 60 * 1000));
    const [order] = await w.renewals();
    expect(order!.subtotal).toBe(2 * 1140);
    expect(await w.mails()).toContain("subscription_changed");
  });

  it("Pausieren aus dem Angebot geht auch, wenn der Kunde sonst nicht pausieren darf", async () => {
    const w = await world({ settings: { customerActions: [], maxPauseDays: 30 } });
    const now = new Date();
    await w.inTenant((tx) =>
      acceptRetentionOffer(
        tx,
        w.tenant,
        w.contract.email,
        w.contract.number,
        "not_needed",
        null,
        now,
      ),
    );
    const after = await w.reload();
    expect(after.status).toBe("paused");
    expect(Math.round((after.pausedUntil!.getTime() - now.getTime()) / DAY)).toBeGreaterThanOrEqual(
      59,
    );
    // Unbekannter Grund oder Grund ohne Angebot: Fehler, keine Änderung
    await expect(
      w.inTenant((tx) =>
        acceptRetentionOffer(tx, w.tenant, w.contract.email, w.contract.number, "unhappy", null),
      ),
    ).rejects.toThrow(PortalError);
  });

  it("Angebot abgelehnt: Kündigung mit Grund, im Verlauf steht beides", async () => {
    const w = await world();
    const result = await w.inTenant((tx) =>
      cancelFromPortal(
        tx,
        w.tenant,
        w.contract.email,
        w.contract.number,
        "too_expensive",
        "anderswo günstiger",
      ),
    );
    expect(result.cancellation.applied).toBe(true);
    expect((await w.reload()).status).toBe("cancelled");
    const [row] = await w.inTenant((tx) =>
      tx
        .select({ reason: subscriptionCancellations.reason })
        .from(subscriptionCancellations)
        .where(eq(subscriptionCancellations.contractId, w.contract.id)),
    );
    expect(row!.reason).toBe("Zu teuer: anderswo günstiger");
    expect(await eventDetails(w, "cancelled")).toEqual([
      expect.objectContaining({
        reason: "too_expensive",
        offerDeclined: true,
        via: "Kundenportal",
      }),
    ]);
  });

  it("Kündigungsbutton (§ 312k) kündigt weiterhin sofort, ohne Angebot", async () => {
    const w = await world();
    await slowerPlan(w);
    const result = await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika Mustermann",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    expect(result.cancellation.applied).toBe(true);
    expect((await w.reload()).status).toBe("cancelled");
    expect(await w.events()).not.toContain("retention_accepted");
  });
});

describe("Gründe einstellen", () => {
  it("speichert eigene Gründe, „Anderer Grund“ bleibt fest, Angebote werden geprüft", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      saveCancelReasons(tx, w.tenant, [
        { id: "umzug", label: " Ich ziehe um ", offer: { type: "skip" } },
        { id: "other", label: "Doppelt", offer: null },
        { id: "leer", label: "  ", offer: null },
      ]),
    );
    expect(await w.inTenant((tx) => getCancelReasons(tx))).toEqual([
      { id: "umzug", label: "Ich ziehe um", offer: { type: "skip" } },
    ]);
    const list = await choices(w);
    expect(list.map((c) => [c.id, c.offer?.type ?? null])).toEqual([
      ["umzug", "skip"],
      ["other", null],
    ]);
    await expect(
      w.inTenant((tx) =>
        saveCancelReasons(tx, w.tenant, [
          { id: "x", label: "Zu teuer", offer: { type: "discount", percent: 80, deliveries: 3 } },
        ]),
      ),
    ).rejects.toThrow("1 bis 50");
  });
});
