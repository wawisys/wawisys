import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { applyPaymentStatus } from "./queries/orders.js";
import {
  createSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
  setPlanAssignments,
} from "./queries/selling-plans.js";
import { bookStock } from "./queries/stock.js";
import {
  addOneTimeItem,
  cancelFromPortal,
  changeInterval,
  changeQuantity,
  changeShippingAddress,
  completeMandateUpdate,
  MANDATE_REFUND_JOB,
  portalOptions,
  setMandatePayment,
  startMandateUpdate,
  swapLine,
  consumePortalLink,
  listPortalContracts,
  pauseSubscription,
  PortalError,
  portalEmail,
  requestPortalLink,
  rescheduleNextDelivery,
  skipNextDelivery,
} from "./queries/subscription-portal.js";
import { cycleDate } from "./queries/subscription-renewals.js";
import {
  jobs,
  orderItems,
  sellingPlanAssignments,
  tenants,
  user,
  variants,
} from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";
import { CUSTOMER_ACTION_KEYS, deliveryDate } from "./subscription-rules.js";

/* Kundenportal (Sprint S4): Anmeldelink, Sitzung, Übersicht, Aktionen „durch Kunde“. */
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

/** Anmeldelink aus dem Mail-Job holen (wie ihn der Kunde in der Mail bekäme) */
async function linkFor(w: Awaited<ReturnType<typeof world>>) {
  return w.inTenant(async (tx) => {
    const rows = await tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, "mail"));
    return rows.map((r) => r.payload).findLast((p) => p.template === "subscription_portal_link")
      ?.token as string | undefined;
  });
}

describe("Anmelden per Link", () => {
  it("unbekannte Adresse: kein Link; bekannte: einmal und 30 Minuten gültig, Sitzung 30 Tage", async () => {
    const w = await world();
    const now = new Date();
    expect(
      await w.inTenant((tx) => requestPortalLink(tx, w.tenant, "fremd@example.com", now)),
    ).toBe(false);
    expect(await linkFor(w)).toBeUndefined();

    // Groß- und Kleinschreibung egal
    expect(
      await w.inTenant((tx) =>
        requestPortalLink(tx, w.tenant, w.contract.email.toUpperCase(), now),
      ),
    ).toBe(true);
    const token = (await linkFor(w))!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    // Abgelaufen nach 30 Minuten
    expect(
      await w.inTenant((tx) =>
        consumePortalLink(tx, w.tenant, token, new Date(now.getTime() + 31 * 60_000)),
      ),
    ).toBeNull();
    const session = await w.inTenant((tx) => consumePortalLink(tx, w.tenant, token, now));
    expect(session).toBeTruthy();
    // Nur einmal
    expect(await w.inTenant((tx) => consumePortalLink(tx, w.tenant, token, now))).toBeNull();

    expect(await w.inTenant((tx) => portalEmail(tx, session!, now))).toBe(w.contract.email);
    expect(
      await w.inTenant((tx) => portalEmail(tx, session!, new Date(now.getTime() + 31 * 24 * HOUR))),
    ).toBeNull();
    expect(await w.inTenant((tx) => portalEmail(tx, "erfunden-erfunden-erfunden", now))).toBeNull();
  });

  it("Link und Sitzung gelten nur in ihrer Firma", async () => {
    const a = await world();
    const b = await world();
    await a.inTenant((tx) => requestPortalLink(tx, a.tenant, a.contract.email));
    const token = (await linkFor(a))!;
    expect(await b.inTenant((tx) => consumePortalLink(tx, b.tenant, token))).toBeNull();
    const session = await a.inTenant((tx) => consumePortalLink(tx, a.tenant, token));
    expect(await b.inTenant((tx) => portalEmail(tx, session!))).toBeNull();
  });
});

describe("Übersicht", () => {
  it("zeigt nur Abos der Adresse, mit nächstem Preis und Lieferungen", async () => {
    const w = await world();
    const list = await w.inTenant((tx) => listPortalContracts(tx, w.contract.email));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ nextLocked: false });
    expect(list[0]!.next).toMatchObject({ delivery: 2, total: 2 * 1341 + 490 });
    expect(list[0]!.deliveries.map((d) => [d.cycle, d.status])).toEqual([[1, "paid"]]);
    expect(await w.inTenant((tx) => listPortalContracts(tx, "fremd@example.com"))).toEqual([]);
  });

  it("fremde Abo-Nummer → nicht gefunden", async () => {
    const w = await world();
    await expect(
      w.inTenant((tx) => skipNextDelivery(tx, w.tenant, "fremd@example.com", w.contract.number)),
    ).rejects.toThrow(PortalError);
  });
});

describe("Aktionen", () => {
  it("überspringen: Lieferung fällt aus, Planer bestellt erst zum übernächsten Termin", async () => {
    const w = await world();
    const due = w.contract.nextAt!;
    const next = await w.inTenant((tx) =>
      skipNextDelivery(tx, w.tenant, w.contract.email, w.contract.number),
    );
    expect(next.getTime()).toBe(deliveryDate(w.contract.startedAt, "week", 4, 3).getTime());
    expect((await w.cycles()).at(-1)).toMatchObject({ cycle: 2, status: "skipped" });
    expect((await w.plan(new Date(due.getTime() + HOUR))).charges).toEqual([]);
    const { charges } = await w.plan(new Date(next.getTime() + HOUR));
    expect(charges).toHaveLength(1);
    expect((await w.renewals())[0]!.subscriptionCycle).toBe(3);
    expect(await w.events()).toEqual(["created", "skipped"]);
    expect(await w.mails()).toContain("subscription_changed");
  });

  it("pausieren: Erinnerung vor dem Ende, danach geht es im Takt ab dem Ende weiter", async () => {
    const w = await world();
    const now = new Date();
    const until = new Date(now.getTime() + 40 * DAY);
    await w.inTenant((tx) =>
      pauseSubscription(tx, w.tenant, w.contract.email, w.contract.number, until, now),
    );
    expect(await w.reload()).toMatchObject({ status: "paused", anchorCycle: 2 });
    // Am alten Termin passiert nichts
    expect((await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR))).charges).toEqual([]);
    // Drei Tage vor Ende der Pause: Erinnerung
    expect((await w.plan(new Date(until.getTime() - 3 * DAY + HOUR))).reminders).toBe(1);
    const { charges, resumed } = await w.plan(new Date(until.getTime() + HOUR));
    expect(resumed).toBe(1);
    expect(charges).toHaveLength(1);
    const contract = await w.reload();
    expect(contract.status).toBe("active");
    expect(cycleDate(contract, 3).getTime()).toBe(deliveryDate(until, "week", 4, 2).getTime());
  });

  it("pausieren und verschieben nur in den Grenzen der Einstellungen", async () => {
    const w = await world({ settings: { maxPauseDays: 30, maxRescheduleDays: 7 } });
    const now = new Date();
    await expect(
      w.inTenant((tx) =>
        pauseSubscription(
          tx,
          w.tenant,
          w.contract.email,
          w.contract.number,
          new Date(now.getTime() + 31 * DAY),
          now,
        ),
      ),
    ).rejects.toThrow("höchstens 30 Tage");
    await expect(
      w.inTenant((tx) =>
        rescheduleNextDelivery(
          tx,
          w.tenant,
          w.contract.email,
          w.contract.number,
          new Date(w.contract.nextAt!.getTime() + 8 * DAY),
          now,
        ),
      ),
    ).rejects.toThrow("höchstens 7 Tage");
    await expect(
      w.inTenant((tx) =>
        rescheduleNextDelivery(tx, w.tenant, w.contract.email, w.contract.number, now, now),
      ),
    ).rejects.toThrow("ab morgen");
  });

  it("verschieben: neuer Termin, die folgenden richten sich danach", async () => {
    const w = await world();
    const to = new Date(w.contract.nextAt!.getTime() + 5 * DAY);
    await w.inTenant((tx) =>
      rescheduleNextDelivery(tx, w.tenant, w.contract.email, w.contract.number, to),
    );
    const contract = await w.reload();
    expect(contract.nextAt!.getTime()).toBe(to.getTime());
    expect(cycleDate(contract, 3).getTime()).toBe(deliveryDate(to, "week", 4, 2).getTime());
    const { charges } = await w.plan(new Date(to.getTime() + HOUR));
    expect(charges).toHaveLength(1);
  });

  it("nicht erlaubte Aktion und schon bestellte Lieferung werden abgelehnt", async () => {
    const w = await world();
    await w.inTenant((tx) =>
      saveSubscriptionSettings(tx, w.tenant, {
        ...DEFAULT_SUBSCRIPTION_SETTINGS,
        enabled: true,
        customerActions: ["pause"],
      }),
    );
    await expect(
      w.inTenant((tx) => skipNextDelivery(tx, w.tenant, w.contract.email, w.contract.number)),
    ).rejects.toThrow("nur selbst ändern");

    const v = await world();
    await v.plan(new Date(v.contract.nextAt!.getTime() + HOUR));
    await expect(
      v.inTenant((tx) => skipNextDelivery(tx, v.tenant, v.contract.email, v.contract.number)),
    ).rejects.toThrow("schon bestellt");
    // Adresse geht – gilt aber erst ab der übernächsten Lieferung
    const result = await v.inTenant((tx) =>
      changeShippingAddress(tx, v.tenant, v.contract.email, v.contract.number, {
        name: "Erika Neu",
        street: "Neuweg 2",
        postalCode: "20095",
        city: "Hamburg",
        country: "DE",
      }),
    );
    expect(result.fromNext).toBe(false);
    expect((await v.reload()).shippingAddress.city).toBe("Hamburg");
    expect((await v.renewals())[0]!.shippingAddress.city).toBe("Berlin");
  });

  it("kündigen im Portal: wie der Kündigungsbutton, Verlauf „Kundenportal“", async () => {
    const w = await world();
    const result = await w.inTenant((tx) =>
      cancelFromPortal(tx, w.tenant, w.contract.email, w.contract.number, null, "zu viel Kaffee"),
    );
    expect(result.cancellation.applied).toBe(true);
    expect(await w.reload()).toMatchObject({ status: "cancelled", nextAt: null });
    expect(await w.mails()).toEqual(
      expect.arrayContaining(["cancellation_confirmation", "cancellation_notification"]),
    );
  });
});

describe("Inhalt ändern (Schritt 2)", () => {
  /** Weiterer Artikel in der Firma; optional dem Plan des Abos zugeordnet */
  async function product(
    w: Awaited<ReturnType<typeof world>>,
    title: string,
    price: number,
    stock: number,
    planId: string | null,
  ) {
    return w.inTenant(async (tx) => {
      const id = await saveProduct(tx, w.tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${title}-${randomUUID().slice(0, 6)}`,
            ean: null,
            priceGross: price,
            taxRate: 7,
          },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      if (stock > 0)
        await bookStock(tx, w.tenant, { variantId: variant, quantity: stock, reason: "receipt" });
      if (planId) {
        const current = await tx
          .select({ productId: sellingPlanAssignments.productId })
          .from(sellingPlanAssignments)
          .where(eq(sellingPlanAssignments.sellingPlanId, planId));
        await setPlanAssignments(tx, w.tenant, planId, {
          productIds: [...current.flatMap((c) => (c.productId ? [c.productId] : [])), id],
          variantIds: [],
          categoryIds: [],
        });
      }
      return variant;
    });
  }

  const options = (w: Awaited<ReturnType<typeof world>>) =>
    w.inTenant(async (tx) => portalOptions(tx, await w.reload()));

  it("Intervall wechseln: neuer Plan mit Preis, nächster Termin bleibt, danach neuer Takt", async () => {
    const w = await world();
    const monthly = await w.inTenant(async (tx) => {
      const [row] = await tx
        .select({ productId: variants.productId })
        .from(variants)
        .where(eq(variants.id, w.variant));
      const productId = row!.productId;
      const id = await createSellingPlan(tx, w.tenant, {
        name: "Jeden Monat",
        active: true,
        intervalUnit: "month",
        intervalCount: 1,
        discount: { type: "percent", value: 5 },
        discountSteps: [],
        minDeliveries: null,
        maxDeliveries: null,
        setupFee: 0,
        minOrderValue: null,
        shipping: "normal",
      });
      await setPlanAssignments(tx, w.tenant, id, {
        productIds: [productId!],
        variantIds: [],
        categoryIds: [],
      });
      return id;
    });
    const before = await options(w);
    expect(before.plans).toEqual([
      expect.objectContaining({ id: monthly, name: "Jeden Monat", total: 2 * 1415 + 490 }),
    ]);
    await w.inTenant((tx) =>
      changeInterval(tx, w.tenant, w.contract.email, w.contract.number, monthly),
    );
    const contract = await w.reload();
    expect(contract).toMatchObject({ sellingPlanId: monthly, anchorCycle: 2 });
    expect(contract.nextAt!.getTime()).toBe(w.contract.nextAt!.getTime());
    expect(cycleDate(contract, 3).getTime()).toBe(
      deliveryDate(w.contract.nextAt!, "month", 1, 2).getTime(),
    );
    const { charges } = await w.plan(new Date(contract.nextAt!.getTime() + HOUR));
    expect((await w.renewals()).find((o) => o.id === charges[0])!.subtotal).toBe(2 * 1415);
    expect(await w.events()).toContain("interval_changed");
  });

  it("Menge und Tausch: nächste Bestellung mit neuer Menge und neuem Artikel zum heutigen Preis", async () => {
    const w = await world({ settings: { customerActions: [...CUSTOMER_ACTION_KEYS] } });
    const plan = (await w.reload()).sellingPlanId!;
    const lungo = await product(w, "Lungo", 1690, 20, plan);
    const opts = await options(w);
    expect(opts.swap.map((o) => o.variantId)).toContain(lungo);
    const lineId = (await w.inTenant((tx) => listPortalContracts(tx, w.contract.email)))[0]!
      .lines[0]!.id;
    await w.inTenant((tx) =>
      changeQuantity(tx, w.tenant, w.contract.email, w.contract.number, lineId, 3),
    );
    await w.inTenant((tx) =>
      swapLine(tx, w.tenant, w.contract.email, w.contract.number, lineId, lungo),
    );
    const { charges } = await w.plan(new Date(w.contract.nextAt!.getTime() + HOUR));
    const items = await w.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, charges[0]!)),
    );
    expect(items.map((i) => [i.title, i.quantity, i.unitPrice])).toEqual([["Lungo", 3, 1521]]);
    // Fremder Artikel lässt sich nicht eintauschen
    const other = await product(w, "Fremd", 100, 5, null);
    await expect(
      w.inTenant((tx) =>
        swapLine(tx, w.tenant, w.contract.email, w.contract.number, lineId, other),
      ),
    ).rejects.toThrow("nicht im Abo");
  });

  it("Einmal-Artikel: kommt mit der nächsten Lieferung ohne Abo-Rabatt, danach nicht mehr", async () => {
    const w = await world({ settings: { customerActions: [...CUSTOMER_ACTION_KEYS] } });
    const mug = await product(w, "Becher", 900, 5, null);
    const empty = await product(w, "Ausverkauft", 500, 0, null);
    await w.inTenant((tx) =>
      addOneTimeItem(tx, w.tenant, w.contract.email, w.contract.number, mug, 2),
    );
    await w.inTenant((tx) =>
      addOneTimeItem(tx, w.tenant, w.contract.email, w.contract.number, empty, 1),
    );
    const opts = await options(w);
    expect(opts.pending.map((p) => [p.label.startsWith("Becher"), p.quantity])).toEqual([
      [true, 2],
      [false, 1],
    ]);
    const due = w.contract.nextAt!;
    const { charges } = await w.plan(new Date(due.getTime() + HOUR));
    const items = await w.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, charges[0]!)),
    );
    expect(
      items.map((i) => [i.title, i.quantity, i.unitPrice, Boolean(i.subscriptionTerms)]),
    ).toEqual(
      expect.arrayContaining([
        ["Espresso", 2, 1341, true],
        ["Becher", 2, 900, false],
      ]),
    );
    expect(items).toHaveLength(2);
    await w.inTenant((tx) => applyPaymentStatus(tx, w.tenant, charges[0]!, "paid"));
    // Der ausverkaufte wartet weiter, der Becher ist erledigt
    expect((await options(w)).pending.map((p) => p.quantity)).toEqual([1]);
  });

  it("Zahlungsart ändern: Kleinstbetrag bezahlt → neues Mandat, Erstattung als Job, nur einmal", async () => {
    const w = await world({ prepayment: true });
    const { contract, test } = await w.inTenant((tx) =>
      startMandateUpdate(tx, w.contract.email, w.contract.number),
    );
    expect(test).toBe(false);
    await w.inTenant((tx) => setMandatePayment(tx, contract.id, "tr_mandat1", "cst_neu"));
    const payment = { status: "paid", customerId: "cst_neu", mandateId: "mdt_neu", test: false };
    expect(
      await w.inTenant((tx) => completeMandateUpdate(tx, w.tenant, "tr_mandat1", payment)),
    ).toBe("updated");
    expect(
      await w.inTenant((tx) => completeMandateUpdate(tx, w.tenant, "tr_mandat1", payment)),
    ).toBeNull();
    expect(await w.reload()).toMatchObject({
      paymentMode: "charge",
      mollieMandateId: "mdt_neu",
      mandatePaymentRef: null,
    });
    const refunds = await w.inTenant((tx) =>
      tx.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.type, MANDATE_REFUND_JOB)),
    );
    expect(refunds.map((r) => r.payload.paymentRef)).toEqual(["tr_mandat1"]);
  });
});
