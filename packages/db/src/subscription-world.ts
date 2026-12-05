import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { withTenant, type Database } from "./client.js";
import type { ProductDelivery } from "./catalog-rules.js";
import { setProductDelivery } from "./queries/boxes.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { applyPaymentStatus, markOrderPaid, placeOrder } from "./queries/orders.js";
import {
  createSellingPlan,
  DEFAULT_SUBSCRIPTION_SETTINGS,
  saveSubscriptionSettings,
  setPlanAssignments,
  type SellingPlanInput,
  type SubscriptionSettings,
} from "./queries/selling-plans.js";
import { bookStock, stockForVariants } from "./queries/stock.js";
import { contractsForOrder } from "./queries/subscription-contracts.js";
import { planRenewals, SUBSCRIPTION_CHARGE_JOB } from "./queries/subscription-renewals.js";
import { createTenant } from "./queries/tenants.js";
import {
  jobs,
  orders,
  subscriptionContracts,
  subscriptionCycles,
  subscriptionEvents,
  user,
} from "./schema/index.js";

/*
 * Testaufbau für Kundenabos (DB-Tests S3/S4): eine Firma mit Artikel, Plan und bezahltem Abo.
 * Keine Testdatei – wird von den *.db.test.ts importiert.
 */

const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

const plan = (overrides: Partial<SellingPlanInput> = {}): SellingPlanInput => ({
  name: "Alle 4 Wochen",
  active: true,
  intervalUnit: "week",
  intervalCount: 4,
  discount: { type: "percent", value: 10 },
  discountSteps: [],
  minDeliveries: null,
  maxDeliveries: null,
  setupFee: 0,
  minOrderValue: null,
  shipping: "normal",
  ...overrides,
});

/**
 * Eine Firma mit einem Artikel (Espresso, 14,90 €, 7 %), Bestand, Abo-Plan – und einem bezahlten
 * Abo darüber. Jede Prüfung bekommt ihre eigene Firma, damit sich die Planerläufe nicht stören.
 */
export function worldFactory(app: Database, run: string, created: string[]) {
  return async function world(
    options: {
      plan?: Partial<SellingPlanInput>;
      settings?: Partial<SubscriptionSettings>;
      stock?: number;
      quantity?: number;
      prepayment?: boolean;
      /** Lieferart des Artikels (S8) */
      delivery?: ProductDelivery;
    } = {},
  ) {
    const userId = randomUUID();
    const label = `renew-${created.length}`;
    await app
      .insert(user)
      .values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
    const tenant = await createTenant(app, {
      ownerUserId: userId,
      companyName: label,
      slug: `${label}-${run}`,
    });
    created.push(tenant);
    const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
    const { shopId, variant, planId } = await inTenant(async (tx) => {
      const [shop] = await tx.execute<{ id: string }>(sql`select id from shops limit 1`);
      const productId = await saveProduct(tx, tenant, {
        title: "Espresso",
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          { optionValues: {}, sku: `E-${label}-${run}`, ean: null, priceGross: 1490, taxRate: 7 },
        ],
      });
      const variant = (await getProduct(tx, productId))!.variants[0]!.id;
      if (options.delivery) await setProductDelivery(tx, productId, options.delivery);
      await bookStock(tx, tenant, {
        variantId: variant,
        quantity: options.stock ?? 50,
        reason: "receipt",
      });
      await saveSubscriptionSettings(tx, tenant, {
        ...DEFAULT_SUBSCRIPTION_SETTINGS,
        enabled: true,
        invoiceMode: true,
        ...options.settings,
      });
      const planId = await createSellingPlan(tx, tenant, plan(options.plan));
      await setPlanAssignments(tx, tenant, planId, {
        productIds: [productId],
        variantIds: [],
        categoryIds: [],
      });
      return { shopId: shop!.id, variant, planId };
    });
    const first = await inTenant(async (tx) => {
      const cartId = await createCart(tx, tenant, shopId);
      await addToCart(tx, tenant, cartId, variant, options.quantity ?? 2, planId);
      return placeOrder(tx, {
        tenantId: tenant,
        shopId,
        cartId,
        email: `abo-${label}-${run}@example.com`,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: options.prepayment ? "prepayment" : "mollie",
        note: "",
        test: false,
        smallBusiness: false,
        awaitPayment: !options.prepayment,
        allowSubscriptions: true,
      });
    });
    if (options.prepayment) await inTenant((tx) => markOrderPaid(tx, tenant, first.id));
    else
      await inTenant((tx) =>
        applyPaymentStatus(tx, tenant, first.id, "paid", {
          customerId: "cst_test1",
          mandateId: "mdt_test1",
        }),
      );
    const [contract] = await inTenant((tx) => contractsForOrder(tx, first.id));

    const reload = () =>
      inTenant(async (tx) => {
        const [c] = await tx
          .select()
          .from(subscriptionContracts)
          .where(eq(subscriptionContracts.id, contract!.id));
        return c!;
      });
    const plan_ = (now: Date) => inTenant((tx) => planRenewals(tx, tenant, now));
    const renewals = () =>
      inTenant((tx) =>
        tx
          .select()
          .from(orders)
          .where(eq(orders.subscriptionContractId, contract!.id))
          .orderBy(asc(orders.subscriptionCycle)),
      );
    const cycles = () =>
      inTenant((tx) =>
        tx
          .select()
          .from(subscriptionCycles)
          .where(eq(subscriptionCycles.contractId, contract!.id))
          .orderBy(asc(subscriptionCycles.cycle)),
      );
    const mails = () =>
      inTenant(async (tx) =>
        (
          await tx
            .select({ payload: jobs.payload })
            .from(jobs)
            .where(and(eq(jobs.type, "mail")))
            .orderBy(asc(jobs.createdAt))
        ).map((j) => j.payload.template as string),
      );
    const charges = () =>
      inTenant(async (tx) =>
        (
          await tx
            .select({ payload: jobs.payload })
            .from(jobs)
            .where(eq(jobs.type, SUBSCRIPTION_CHARGE_JOB))
        ).map((j) => j.payload.orderId as string),
      );
    const stock = async () =>
      (await inTenant((tx) => stockForVariants(tx, [variant]))).get(variant) ?? 0;
    const events = () =>
      inTenant(async (tx) =>
        (
          await tx
            .select({ type: subscriptionEvents.type })
            .from(subscriptionEvents)
            .where(eq(subscriptionEvents.contractId, contract!.id))
            .orderBy(asc(subscriptionEvents.createdAt))
        ).map((e) => e.type),
      );
    return {
      tenant,
      shopId,
      planId,
      variant,
      contract: contract!,
      first,
      inTenant,
      reload,
      plan: plan_,
      renewals,
      cycles,
      mails,
      charges,
      stock,
      events,
    };
  };
}
