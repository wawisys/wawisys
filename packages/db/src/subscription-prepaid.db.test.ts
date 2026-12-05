import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { applyPaymentStatus, OrderError, placeOrder } from "./queries/orders.js";
import { createSubscriptionCancellation } from "./queries/subscription-contracts.js";
import { buyPrepaidBlock, changeQuantity, PortalError } from "./queries/subscription-portal.js";
import {
  orderItems,
  shops,
  subscriptionContracts,
  subscriptionLines,
  tenants,
  user,
} from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/* Prepaid und Geschenk-Abo (Sprint S7 Schritt 2). */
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

/** Nächsten Termin abarbeiten (Planer kurz nach dem Termin) */
async function deliverNext(w: World) {
  const c = await w.reload();
  await w.plan(new Date(c.nextAt!.getTime() + HOUR));
}

const paid = (w: World, orderId: string) =>
  w.inTenant((tx) =>
    applyPaymentStatus(tx, w.tenant, orderId, "paid", { customerId: null, mandateId: null }),
  );

// Espresso 14,90 € − 10 % = 13,41 €, 2 Stück je Lieferung; Versand 4,90 € (frei ab 50 €)
const PER_DELIVERY = 2 * 1341;
const SHIPPING = 490;

describe("Prepaid", () => {
  it("6 Lieferungen vorab: eine Zahlung, 6 Lieferungen, danach Ende", async () => {
    const w = await world({ plan: { prepaid: { deliveries: 6, after: "end" } } });
    // Eine Zahlung über alle 6 Lieferungen, Versand je Lieferung
    expect(w.first.subtotal).toBe(6 * PER_DELIVERY);
    expect(w.first.shippingCost).toBe(6 * SHIPPING);
    const [item] = await w.inTenant((tx) =>
      tx.select().from(orderItems).where(eq(orderItems.orderId, w.first.id)),
    );
    expect(item!.label).toBe("6 Lieferungen im Voraus");
    const [line] = await w.inTenant((tx) =>
      tx.select().from(subscriptionLines).where(eq(subscriptionLines.contractId, w.contract.id)),
    );
    expect(line!.label).toBe("");
    expect(w.contract.prepaidThrough).toBe(6);

    for (let i = 0; i < 5; i++) await deliverNext(w);
    const renewals = await w.renewals();
    expect(renewals).toHaveLength(5);
    expect(renewals.every((o) => o.total === 0 && o.status === "paid")).toBe(true);
    expect(renewals.every((o) => o.paymentProvider === "prepaid")).toBe(true);
    const labels = await w.inTenant((tx) =>
      tx
        .select({ label: orderItems.label })
        .from(orderItems)
        .where(eq(orderItems.orderId, renewals[2]!.id)),
    );
    expect(labels[0]!.label).toBe("Lieferung 4 von 6, bezahlt");
    // Keine weitere Zahlung, keine Vorabankündigung, aber Hinweis vor der letzten Lieferung
    expect(await w.charges()).toEqual([]);
    const mails = await w.mails();
    expect(mails).not.toContain("subscription_reminder");
    expect(mails.filter((m) => m === "subscription_prepaid_ending")).toHaveLength(1);
    expect(await w.stock()).toBe(50 - 6 * 2);
    const after = await w.reload();
    expect(after).toMatchObject({ deliveries: 6, status: "ended", nextAt: null });
  });

  it("läuft danach je Lieferung weiter; ein im Portal gekaufter Block wird einmal abgebucht", async () => {
    const w = await world({ plan: { prepaid: { deliveries: 3, after: "continue" } } });
    // Solange bezahlt ist, bleibt der Inhalt fest
    const [line] = await w.inTenant((tx) =>
      tx.select().from(subscriptionLines).where(eq(subscriptionLines.contractId, w.contract.id)),
    );
    await expect(
      w.inTenant((tx) =>
        changeQuantity(tx, w.tenant, w.contract.email, w.contract.number, line!.id, 3),
      ),
    ).rejects.toThrow(PortalError);

    await deliverNext(w);
    await deliverNext(w);
    expect((await w.reload()).deliveries).toBe(3);
    // Lieferung 4: je Lieferung abgebucht
    await deliverNext(w);
    const fourth = (await w.renewals()).at(-1)!;
    expect(fourth.total).toBe(PER_DELIVERY + SHIPPING);
    expect(await w.charges()).toEqual([fourth.id]);
    await paid(w, fourth.id);

    // Kunde kauft wieder 3 Lieferungen: die nächste bucht den Block ab, die zwei danach sind bezahlt
    await w.inTenant((tx) => buyPrepaidBlock(tx, w.tenant, w.contract.email, w.contract.number));
    await deliverNext(w);
    const block = (await w.renewals()).at(-1)!;
    expect(block.total).toBe(3 * PER_DELIVERY + 3 * SHIPPING);
    await paid(w, block.id);
    expect(await w.reload()).toMatchObject({
      deliveries: 5,
      prepaidThrough: 7,
      prepaidRenew: false,
    });
    await deliverNext(w);
    expect((await w.renewals()).at(-1)).toMatchObject({ total: 0, paymentProvider: "prepaid" });
    expect(await w.charges()).toHaveLength(2);
  });

  it("Kündigung im Prepaid wirkt nach der letzten bezahlten Lieferung", async () => {
    const w = await world({ plan: { prepaid: { deliveries: 4, after: "continue" } } });
    const { endsAfterDelivery } = await w.inTenant((tx) =>
      createSubscriptionCancellation(tx, w.tenant, {
        name: "Erika Mustermann",
        email: w.contract.email,
        contract: String(w.contract.number),
        kind: "ordinary",
        reason: "",
        effectiveDate: null,
      }),
    );
    expect(endsAfterDelivery).toBe(4);
    for (let i = 0; i < 3; i++) await deliverNext(w);
    expect(await w.reload()).toMatchObject({ deliveries: 4, status: "ended" });
    expect(await w.charges()).toEqual([]);
  });
});

describe("Geschenk-Abo", () => {
  it("Lieferadresse des Beschenkten, Geschenkmail, endet nach dem Block", async () => {
    const w = await world({ plan: { prepaid: { deliveries: 2, after: "continue" } } });
    const recipient = {
      name: "Max Beschenkt",
      street: "Gartenweg 2",
      postalCode: "20095",
      city: "Hamburg",
      country: "DE",
    };
    const giftInfo = {
      recipientEmail: `max-${run}@example.com`,
      message: "Alles Gute!",
      from: "Erika",
    };
    const order = await w.inTenant(async (tx) => {
      const [shop] = await tx.select().from(shops);
      const cartId = await createCart(tx, w.tenant, shop!.id);
      await addToCart(tx, w.tenant, cartId, w.variant, 1, w.contract.sellingPlanId);
      return placeOrder(tx, {
        tenantId: w.tenant,
        shopId: shop!.id,
        cartId,
        email: `schenker-${run}@example.com`,
        phone: null,
        billingAddress: w.contract.billingAddress,
        shippingAddress: recipient,
        paymentProvider: "mollie",
        note: "",
        test: false,
        smallBusiness: false,
        awaitPayment: true,
        allowSubscriptions: true,
        giftInfo,
      });
    });
    await w.inTenant((tx) =>
      applyPaymentStatus(tx, w.tenant, order.id, "paid", {
        customerId: "cst_g",
        mandateId: "mdt_g",
      }),
    );
    const [gift] = await w.inTenant((tx) =>
      tx
        .select()
        .from(subscriptionContracts)
        .where(eq(subscriptionContracts.email, `schenker-${run}@example.com`)),
    );
    expect(gift).toMatchObject({ giftInfo, shippingAddress: recipient, prepaidThrough: 2 });
    // Der Schenkende zahlt nicht weiter, auch wenn der Plan danach weiterläuft
    expect(gift!.terms.prepaid).toEqual({ deliveries: 2, after: "end" });
    expect(await w.mails()).toContain("subscription_gift");
  });

  it("nur mit Prepaid-Plan", async () => {
    const w = await world();
    await expect(
      w.inTenant(async (tx) => {
        const [shop] = await tx.select().from(shops);
        const cartId = await createCart(tx, w.tenant, shop!.id);
        await addToCart(tx, w.tenant, cartId, w.variant, 1, w.contract.sellingPlanId);
        return placeOrder(tx, {
          tenantId: w.tenant,
          shopId: shop!.id,
          cartId,
          email: `x-${run}@example.com`,
          phone: null,
          billingAddress: w.contract.billingAddress,
          shippingAddress: w.contract.shippingAddress,
          paymentProvider: "mollie",
          note: "",
          test: false,
          smallBusiness: false,
          awaitPayment: true,
          allowSubscriptions: true,
          giftInfo: { recipientEmail: null, message: "", from: "Erika" },
        });
      }),
    ).rejects.toThrow(OrderError);
  });
});
