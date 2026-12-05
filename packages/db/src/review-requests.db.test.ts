import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { createDiscountCode } from "./queries/discounts.js";
import { markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import {
  isOptedOut,
  markReviewRequestSent,
  optOutReviewRequests,
  prepareReviewRequestMail,
  reviewRequestForToken,
  reviewRequestStats,
  ReviewRequestError,
  submitRequestedReview,
} from "./queries/review-requests.js";
import { listProductReviews, saveReviewSettings } from "./queries/reviews.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, reviewRequests, shops, tenants, user } from "./schema/index.js";

/* Bitte um Bewertung per Mail (Phase R2) gegen wawisys_test, als App-Rolle. */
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
let tenant = "";
let shopId = "";
const products: { id: string; variant: string }[] = [];
const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const DAY = 86_400_000;
const address = {
  name: "Erika Muster",
  street: "A 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

/** Bestellung beider Artikel, bezahlt und versendet */
async function shippedOrder(email: string, consent: boolean) {
  return inTenant(async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    for (const p of products) await addToCart(tx, tenant, cartId, p.variant, 1);
    const order = await placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email,
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      reviewConsent: consent,
    });
    await markOrderPaid(tx, tenant, order.id);
    await shipOrder(tx, tenant, order.id, { carrier: null, trackingNumber: null });
    const [request] = await tx
      .select()
      .from(reviewRequests)
      .where(eq(reviewRequests.orderId, order.id));
    return { order, request: request ?? null };
  });
}

const review = (productId: string) => ({
  productId,
  name: "Erika Muster",
  rating: 2,
  title: "",
  body: "Ganz okay, aber zu klein.",
});

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "rr", email: `rr-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Anfrage GmbH",
    slug: `rr-${run}`,
  });
  await inTenant(async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    for (const [title, sku] of [
      ["Mütze", "M"],
      ["Schal", "S"],
    ] as const) {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          { optionValues: {}, sku: `${sku}-${run}`, ean: null, priceGross: 1990, taxRate: 19 },
        ],
      });
      const variant = (await getProduct(tx, id))!.variants[0]!.id;
      await bookStock(tx, tenant, { variantId: variant, quantity: 50, reason: "receipt" });
      products.push({ id, variant });
    }
    const code = await createDiscountCode(tx, tenant, {
      code: "DANKE10",
      kind: "percent",
      value: 10,
      minSubtotal: null,
      startsAt: null,
      endsAt: null,
      usageLimit: null,
      perCustomerLimit: 1,
      firstOrderOnly: false,
      active: true,
      subscriptionScope: "first",
      subscriptionDeliveries: null,
    });
    await saveReviewSettings(tx, tenant, {
      enabled: true,
      requestsEnabled: true,
      requestDelayDays: 5,
      reminderDays: 7,
      thanksCodeId: code.id,
      thanksScope: "photo",
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Bitte um Bewertung", () => {
  it("nur mit Häkchen, geplant x Tage nach dem Versand", async () => {
    const without = await shippedOrder(`ohne-${run}@example.com`, false);
    expect(without.request).toBeNull();
    const { order, request } = await shippedOrder(`mit-${run}@example.com`, true);
    expect(order.reviewConsentAt).toBeInstanceOf(Date);
    expect(request).toMatchObject({ status: "scheduled", email: `mit-${run}@example.com` });
    const days = (request!.dueAt.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(4.9);
    expect(days).toBeLessThan(5.1);
    const [job] = await inTenant((tx) =>
      tx
        .select()
        .from(jobs)
        .where(sql`${jobs.payload} ->> 'requestId' = ${request!.id}`),
    );
    expect(job).toMatchObject({ type: "mail", payload: { template: "review_request", step: 1 } });
    expect(job!.runAfter.getTime()).toBe(request!.dueAt.getTime());
  });

  it("Mail, Bewerten ohne Login mit Dankeschön nur mit Foto, danach keine Erinnerung", async () => {
    const email = `kundin-${run}@example.com`;
    const { request } = await shippedOrder(email, true);
    // Erinnerung vor der ersten Mail gibt es nicht
    expect(await inTenant((tx) => prepareReviewRequestMail(tx, request!.id, 2))).toBeNull();
    const mail = await inTenant((tx) => prepareReviewRequestMail(tx, request!.id, 1));
    expect(mail).toMatchObject({ email, name: "Erika Muster", step: 1 });
    expect(mail!.products.map((p) => p.title)).toEqual(["Mütze", "Schal"]);
    await inTenant((tx) => markReviewRequestSent(tx, tenant, request!.id, 1));
    const reminders = await inTenant((tx) =>
      tx
        .select()
        .from(jobs)
        .where(
          sql`${jobs.payload} ->> 'requestId' = ${request!.id} and ${jobs.payload} ->> 'step' = '2'`,
        ),
    );
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.runAfter.getTime() - Date.now()).toBeGreaterThan(6.9 * DAY);

    const page = await inTenant((tx) => reviewRequestForToken(tx, mail!.token));
    expect(page!.products.map((p) => [p.title, p.reviewed])).toEqual([
      ["Mütze", false],
      ["Schal", false],
    ]);
    const photo = { basePath: "reviews/x/a", widths: [320], width: 800, height: 600 };
    const first = await inTenant((tx) =>
      submitRequestedReview(tx, tenant, mail!.token, review(products[0]!.id), [photo]),
    );
    expect(first).toMatchObject({ outcome: "published", thanksCode: "DANKE10" });
    const second = await inTenant((tx) =>
      submitRequestedReview(tx, tenant, mail!.token, review(products[1]!.id)),
    );
    expect(second.thanksCode).toBeNull();
    const [shown] = await inTenant((tx) => listProductReviews(tx, products[0]!.id));
    expect(shown).toMatchObject({ verified: true, incentivized: true, rating: 2 });
    const [plain] = await inTenant((tx) => listProductReviews(tx, products[1]!.id));
    expect(plain!.incentivized).toBe(false);
    // Alles bewertet: erledigt, die Erinnerung geht nicht raus
    expect(await inTenant((tx) => prepareReviewRequestMail(tx, request!.id, 2))).toBeNull();
    const [done] = await inTenant((tx) =>
      tx.select().from(reviewRequests).where(eq(reviewRequests.id, request!.id)),
    );
    expect(done!.status).toBe("done");
    expect(await inTenant((tx) => reviewRequestStats(tx))).toMatchObject({ sent: 1, reviewed: 1 });

    // Fremder Artikel und abgelaufener Link
    const other = await shippedOrder(`anders-${run}@example.com`, true);
    const otherMail = await inTenant((tx) => prepareReviewRequestMail(tx, other.request!.id, 1));
    await inTenant((tx) => markReviewRequestSent(tx, tenant, other.request!.id, 1));
    await expect(
      inTenant((tx) => submitRequestedReview(tx, tenant, otherMail!.token, review(randomUUID()))),
    ).rejects.toBeInstanceOf(ReviewRequestError);
    expect(
      await inTenant((tx) =>
        reviewRequestForToken(tx, otherMail!.token, new Date(Date.now() + 61 * DAY)),
      ),
    ).toBeNull();
  });

  it("storniert oder abgemeldet: keine Mail, keine neuen Anfragen", async () => {
    const cancelled = await shippedOrder(`storno-${run}@example.com`, true);
    // Versendete Bestellungen storniert der Admin nicht – die Anfrage prüft trotzdem den Stand
    await inTenant((tx) =>
      tx.execute(sql`update orders set status = 'cancelled' where id = ${cancelled.order.id}`),
    );
    expect(
      await inTenant((tx) => prepareReviewRequestMail(tx, cancelled.request!.id, 1)),
    ).toBeNull();
    const [skipped] = await inTenant((tx) =>
      tx.select().from(reviewRequests).where(eq(reviewRequests.id, cancelled.request!.id)),
    );
    expect(skipped).toMatchObject({ status: "skipped", skipReason: "Bestellung storniert" });

    const email = `weg-${run}@example.com`;
    const first = await shippedOrder(email, true);
    const mail = await inTenant((tx) => prepareReviewRequestMail(tx, first.request!.id, 1));
    expect(await inTenant((tx) => optOutReviewRequests(tx, tenant, mail!.token))).toBe(true);
    expect(await inTenant((tx) => isOptedOut(tx, email.toUpperCase()))).toBe(true);
    const again = await shippedOrder(email, true);
    expect(again.request).toBeNull();
    expect(await inTenant((tx) => optOutReviewRequests(tx, tenant, "x".repeat(32)))).toBe(false);
  });
});
