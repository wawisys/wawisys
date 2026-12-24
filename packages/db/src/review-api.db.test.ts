import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { listFeedProducts } from "./queries/chatgpt-ads.js";
import { saveProduct } from "./queries/catalog.js";
import {
  featuredReviews,
  getReviewJson,
  listFeedReviews,
  listReviewsJson,
  productReviewStats,
  shopReviewSummary,
} from "./queries/review-api.js";
import {
  bulkReviewAction,
  confirmReview,
  moderateReview,
  saveReviewSettings,
  submitReview,
  type NewReview,
  type ReviewSettings,
} from "./queries/reviews.js";
import { createTenant } from "./queries/tenants.js";
import { createWebhookEndpoint } from "./queries/webhooks.js";
import { jobs, products, tenants, user } from "./schema/index.js";

/* Bewertungen nach außen (Sprint R5): JSON, Webhooks, Abschnitt, Siegel, Feeds – als App-Rolle. */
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
let other = "";
let product = "";
let hidden = "";

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const settings = (s: Partial<ReviewSettings> = {}) =>
  inTenant((tx) =>
    saveReviewSettings(tx, tenant, {
      enabled: true,
      whoCanReview: "everyone",
      publish: "review",
      notifyMerchant: false,
      ...s,
    }),
  );

/** Abgeben und gleich bestätigen (wie der Link in der Mail) */
async function review(input: Partial<NewReview> = {}): Promise<string> {
  const { id } = await inTenant((tx) =>
    submitReview(tx, tenant, {
      productId: product,
      variantLabel: "",
      email: `k-${randomUUID().slice(0, 6)}@example.com`,
      name: "Erika Mustermann",
      rating: 5,
      title: "Prima",
      body: "Sehr gut verarbeitet.",
      ...input,
    }),
  );
  const [job] = await inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(sql`${jobs.payload} ->> 'reviewId' = ${id}`),
  );
  await inTenant((tx) => confirmReview(tx, job!.payload.token as string));
  return id;
}

/** Eingereihte Webhooks eines Typs zu einer Bewertung */
const hooks = (type: string, reviewId: string) =>
  inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.type, "webhook"),
          sql`${jobs.payload} -> 'event' ->> 'type' = ${type}`,
          sql`${jobs.payload} -> 'event' -> 'data' -> 'review' ->> 'id' = ${reviewId}`,
        ),
      ),
  );

beforeAll(async () => {
  await runMigrations(owner);
  const make = async (slug: string) => {
    const userId = randomUUID();
    await app.insert(user).values({ id: userId, name: "r5", email: `${slug}@wawisys.test` });
    return createTenant(app, { ownerUserId: userId, companyName: "R5 GmbH", slug });
  };
  tenant = await make(`r5-${run}`);
  other = await make(`r5b-${run}`);
  await inTenant(async (tx) => {
    product = await saveProduct(tx, tenant, {
      title: "Teekanne",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        {
          optionValues: {},
          sku: `TK-${run}`,
          ean: "4006381333931",
          priceGross: 2990,
          taxRate: 19,
        },
      ],
    });
    hidden = await saveProduct(tx, tenant, {
      title: "Mitgliederkanne",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `MK-${run}`, ean: null, priceGross: 990, taxRate: 19 }],
    });
    await tx.update(products).set({ membersOnly: true }).where(eq(products.id, hidden));
    await createWebhookEndpoint(tx, tenant, {
      url: "https://example.com/hook",
      events: ["review.created", "review.published"],
      secretEncrypted: "x",
    });
  });
  await settings();
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(tenants).where(eq(tenants.id, other));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Webhooks zu Bewertungen (R5)", () => {
  it("meldet review.created bei der Bestätigung und review.published erst bei der Freigabe", async () => {
    const id = await review({ rating: 2, body: "Tropft beim Gießen." });
    expect(await hooks("review.created", id)).toHaveLength(1);
    expect(await hooks("review.published", id)).toHaveLength(0);
    const [created] = await hooks("review.created", id);
    const data = (created!.payload.event as { data: { review: Record<string, unknown> } }).data;
    expect(data.review).toMatchObject({ id, status: "pending", rating: 2, source: "shop" });

    await inTenant((tx) => moderateReview(tx, id, { status: "published" }));
    const [published] = await hooks("review.published", id);
    expect(
      (published!.payload.event as { data: { review: { status: string } } }).data.review.status,
    ).toBe("published");
    // Noch einmal freigeben meldet nichts Neues
    await inTenant((tx) => moderateReview(tx, id, { status: "published" }));
    expect(await hooks("review.published", id)).toHaveLength(1);
  });

  it("Massenfreigabe meldet nur, wer vorher nicht sichtbar war; sofort veröffentlicht meldet beides", async () => {
    const pending = await review({ rating: 4 });
    const already = await review({ rating: 5 });
    await inTenant((tx) => moderateReview(tx, already, { status: "published" }));
    await inTenant((tx) => bulkReviewAction(tx, [pending, already], { kind: "publish" }));
    expect(await hooks("review.published", pending)).toHaveLength(1);
    expect(await hooks("review.published", already)).toHaveLength(1);

    await settings({ publish: "instant" });
    const instant = await review({ rating: 5, body: "Gleich sichtbar." });
    expect(await hooks("review.created", instant)).toHaveLength(1);
    expect(await hooks("review.published", instant)).toHaveLength(1);
    await settings();
  });
});

describe("Bewertungen als JSON, Abschnitt, Siegel und Feeds (R5)", () => {
  it("JSON nur bestätigte, mit Filtern; Abschnitt und Siegel zählen nur öffentliche Artikel", async () => {
    // Unbestätigt: nirgends
    const { id: unconfirmed } = await inTenant((tx) =>
      submitReview(tx, tenant, {
        productId: product,
        variantLabel: "",
        email: "offen@example.com",
        name: "Offen",
        rating: 1,
        title: "",
        body: "Noch nicht bestätigt.",
      }),
    );
    expect(await inTenant((tx) => getReviewJson(tx, unconfirmed))).toBeNull();
    const all = await inTenant((tx) => listReviewsJson(tx, { limit: 100 }));
    expect(all.map((r) => r.id)).not.toContain(unconfirmed);
    expect(all[0]).toMatchObject({ product: { id: product, title: "Teekanne" } });
    expect(all[0]!.email).toMatch(/@example\.com$/);
    expect(all[0]!.display_name).toBe("Erika M.");
    const published = await inTenant((tx) => listReviewsJson(tx, { status: "published" }));
    expect(published.every((r) => r.status === "published")).toBe(true);
    const twos = await inTenant((tx) => listReviewsJson(tx, { stars: 2 }));
    expect(twos.map((r) => r.rating)).toEqual([2]);

    // Bewertung zu einem Artikel nur für Mitglieder zählt nirgends öffentlich
    await settings({ publish: "instant" });
    await review({ productId: hidden, rating: 1, body: "Geheim." });
    await settings();
    const summary = await inTenant((tx) => shopReviewSummary(tx));
    const publishedHere = await inTenant((tx) =>
      listReviewsJson(tx, { status: "published", productId: product }),
    );
    expect(summary.count).toBe(publishedHere.length);
    const average = publishedHere.reduce((n, r) => n + r.rating, 0) / publishedHere.length;
    expect(summary.average).toBe(Math.round(average * 10) / 10);

    const good = await inTenant((tx) => featuredReviews(tx, { minStars: 4, limit: 10 }));
    expect(good.length).toBeGreaterThan(0);
    expect(good.every((r) => r.rating >= 4 && r.product.slug)).toBe(true);
    const any = await inTenant((tx) => featuredReviews(tx, { minStars: 1, limit: 10 }));
    expect(any.map((r) => r.product.title)).not.toContain("Mitgliederkanne");
    expect(
      await inTenant((tx) => featuredReviews(tx, { minStars: 1, limit: 10, withPhoto: true })),
    ).toEqual([]);
  });

  it("Feeds: Google mit SKU und EAN, ChatGPT mit Anzahl und Durchschnitt – nur bei eingeschalteten Bewertungen", async () => {
    const feed = await inTenant((tx) => listFeedReviews(tx));
    expect(feed.length).toBeGreaterThan(0);
    expect(feed.every((r) => r.product.id === product)).toBe(true);
    expect(feed[0]!.product).toMatchObject({ skus: [`TK-${run}`], eans: ["4006381333931"] });
    const stats = await inTenant((tx) => productReviewStats(tx));
    expect(stats.get(product)!.count).toBe(feed.length);

    const products = await inTenant((tx) => listFeedProducts(tx));
    expect(products.find((p) => p.id === product)!.reviews!.count).toBe(feed.length);
    await settings({ enabled: false });
    const off = await inTenant((tx) => listFeedProducts(tx));
    expect(off.find((p) => p.id === product)!.reviews).toBeUndefined();
    await settings();
  });

  it("eine andere Firma sieht nichts", async () => {
    await withTenant(app, other, async (tx) => {
      expect(await listReviewsJson(tx)).toEqual([]);
      expect(await shopReviewSummary(tx)).toEqual({ count: 0, average: null });
      expect(await listFeedReviews(tx)).toEqual([]);
      expect(await featuredReviews(tx, { minStars: 1, limit: 5 })).toEqual([]);
    });
  });
});
