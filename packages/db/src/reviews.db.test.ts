import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { markOrderPaid, placeOrder } from "./queries/orders.js";
import {
  boughtProduct,
  confirmReview,
  listProductReviews,
  listReviews,
  moderateReview,
  productReviewSummary,
  reviewForToken,
  saveReviewSettings,
  submitReview,
  voteReview,
  type NewReview,
  type ReviewSettings,
} from "./queries/reviews.js";
import { bookStock } from "./queries/stock.js";
import { listStorefrontProducts } from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, reviews, shops, tenants, user } from "./schema/index.js";

/* Bewertungen (Phase R1) gegen wawisys_test, als App-Rolle. */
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
let product = "";
const buyer = `kaeuferin-${run}@example.com`;

const image = (n: number) => ({
  basePath: `reviews/x/bild${n}`,
  widths: [320],
  width: 800,
  height: 600,
});
const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const settings = (s: Partial<ReviewSettings> = {}) =>
  inTenant((tx) =>
    saveReviewSettings(tx, tenant, {
      enabled: true,
      whoCanReview: "buyers",
      publish: "instant",
      ...s,
    }),
  );

/** Abgeben und den Link aus dem Mail-Job holen */
async function submit(input: Partial<NewReview> = {}, images = 0) {
  const { id } = await inTenant((tx) =>
    submitReview(
      tx,
      tenant,
      {
        productId: product,
        variantLabel: "",
        email: buyer,
        name: "Erika Mustermann",
        rating: 5,
        title: "Weich und warm",
        body: "Der Schal ist sehr weich und hält warm.",
        ...input,
      },
      Array.from({ length: images }, (_, i) => image(i)),
    ),
  );
  const [job] = await inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(sql`${jobs.payload} ->> 'reviewId' = ${id}`),
  );
  return { id, token: job!.payload.token as string };
}

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "rev", email: `rev-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Bewertung GmbH",
    slug: `rev-${run}`,
  });
  await inTenant(async (tx) => {
    const shopId = (await tx.select().from(shops))[0]!.id;
    product = await saveProduct(tx, tenant, {
      title: "Schal",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `S-${run}`, ean: null, priceGross: 4990, taxRate: 19 }],
    });
    const variant = (await getProduct(tx, product))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 10, reason: "receipt" });
    const cartId = await createCart(tx, tenant, shopId);
    await addToCart(tx, tenant, cartId, variant, 1);
    const order = await placeOrder(tx, {
      tenantId: tenant,
      shopId,
      cartId,
      email: buyer.toUpperCase(),
      phone: null,
      billingAddress: {
        name: "Erika",
        street: "A 1",
        postalCode: "10115",
        city: "Berlin",
        country: "DE",
      },
      shippingAddress: {
        name: "Erika",
        street: "A 1",
        postalCode: "10115",
        city: "Berlin",
        country: "DE",
      },
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
    });
    await markOrderPaid(tx, tenant, order.id);
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Bewertungen", () => {
  it("erst nach der Bestätigung sichtbar, Käufer verifiziert, Sterne auf der Kachel", async () => {
    await settings();
    // Aus: keine Sterne auf der Kachel
    await inTenant((tx) =>
      saveReviewSettings(tx, tenant, {
        enabled: false,
        whoCanReview: "buyers",
        publish: "instant",
      }),
    );
    const { id, token } = await submit({}, 2);
    expect((await inTenant((tx) => productReviewSummary(tx, product))).count).toBe(0);
    expect(await inTenant((tx) => listReviews(tx))).toHaveLength(0);
    expect((await inTenant((tx) => reviewForToken(tx, token)))?.id).toBe(id);
    await settings();
    const result = await inTenant((tx) => confirmReview(tx, token));
    expect(result).toMatchObject({ outcome: "published", productSlug: "schal", removed: [] });
    // Zweimal geht nicht
    expect(await inTenant((tx) => confirmReview(tx, token))).toEqual({ outcome: "invalid" });

    const [shown] = await inTenant((tx) => listProductReviews(tx, product));
    expect(shown).toMatchObject({ displayName: "Erika M.", rating: 5, verified: true });
    expect(shown!.media).toHaveLength(2);
    expect(await inTenant((tx) => productReviewSummary(tx, product))).toEqual({
      count: 1,
      average: 5,
      distribution: [1, 0, 0, 0, 0],
    });
    const [card] = await inTenant((tx) => listStorefrontProducts(tx));
    expect(card!.rating).toEqual({ average: 5, count: 1 });
  });

  it("nur Käufer: ohne Kauf wird nichts veröffentlicht; für alle: ohne „verifiziert“", async () => {
    const stranger = await submit({ email: `fremd-${run}@example.com`, rating: 1 }, 1);
    const denied = await inTenant((tx) => confirmReview(tx, stranger.token));
    expect(denied).toMatchObject({ outcome: "not_buyer", removed: [image(0)] });
    const [gone] = await inTenant((tx) =>
      tx.select().from(reviews).where(eq(reviews.id, stranger.id)),
    );
    expect(gone).toBeUndefined();

    await settings({ whoCanReview: "everyone" });
    const open = await submit({ email: `fremd-${run}@example.com`, rating: 2, name: "Max" });
    expect((await inTenant((tx) => confirmReview(tx, open.token))).outcome).toBe("published");
    const list = await inTenant((tx) => listProductReviews(tx, product, { sort: "schlechteste" }));
    expect(list.map((r) => [r.displayName, r.rating, r.verified])).toEqual([
      ["Max", 2, false],
      ["Erika M.", 5, true],
    ]);
    expect((await inTenant((tx) => listProductReviews(tx, product, { stars: 5 }))).length).toBe(1);
    expect(
      (await inTenant((tx) => listProductReviews(tx, product, { sort: "fotos" }))).length,
    ).toBe(1);
  });

  it("eine neue Bewertung derselben Adresse ersetzt die alte samt Fotos", async () => {
    const again = await submit({ rating: 4, title: "Nach dem Waschen" });
    const result = await inTenant((tx) => confirmReview(tx, again.token));
    expect(result).toMatchObject({ outcome: "published" });
    expect(result.outcome !== "invalid" && result.removed).toHaveLength(2);
    const mine = await inTenant((tx) =>
      tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.productId, product), eq(reviews.email, buyer))),
    );
    expect(mine.map((r) => [r.rating, r.status])).toEqual([[4, "published"]]);
    expect((await inTenant((tx) => productReviewSummary(tx, product))).average).toBe(3);
  });

  it("Schimpfwort und „erst prüfen“ landen in der Prüfung; Verbergen nur mit Grund", async () => {
    await settings({ whoCanReview: "everyone" });
    const rude = await submit({
      email: `rude-${run}@example.com`,
      body: "Totaler Mist, ihr Wichser",
    });
    expect((await inTenant((tx) => confirmReview(tx, rude.token))).outcome).toBe("pending");
    const [pending] = await inTenant((tx) => listReviews(tx, { status: "pending" }));
    expect(pending).toMatchObject({ id: rude.id, flag: "Schimpfwort" });

    await settings({ whoCanReview: "everyone", publish: "review" });
    const calm = await submit({ email: `ruhig-${run}@example.com`, rating: 1 });
    expect((await inTenant((tx) => confirmReview(tx, calm.token))).outcome).toBe("pending");
    await inTenant((tx) => moderateReview(tx, calm.id, { status: "published" }));
    await expect(
      inTenant((tx) => moderateReview(tx, rude.id, { status: "hidden", reason: " " })),
    ).rejects.toThrow("Bitte einen Grund angeben.");
    await inTenant((tx) =>
      moderateReview(tx, rude.id, { status: "hidden", reason: "Beleidigung oder Hassrede" }),
    );
    const hidden = await inTenant((tx) => listReviews(tx, { status: "hidden" }));
    expect(hidden.map((r) => [r.id, r.flag])).toEqual([[rude.id, "Beleidigung oder Hassrede"]]);
    // Im Shop: Erika (4), Max (2), die freigegebene 1-Stern-Bewertung – nicht die verborgene
    expect((await inTenant((tx) => productReviewSummary(tx, product))).distribution).toEqual([
      0, 1, 0, 1, 1,
    ]);
  });

  it("abgelaufener Link gilt nicht; „Hilfreich?“ einmal je Besucher", async () => {
    const late = await submit({ email: `spaet-${run}@example.com` });
    const later = new Date(Date.now() + 8 * 86_400_000);
    expect(await inTenant((tx) => confirmReview(tx, late.token, later))).toEqual({
      outcome: "invalid",
    });

    const [top] = await inTenant((tx) => listProductReviews(tx, product, { stars: 4 }));
    await inTenant((tx) => voteReview(tx, tenant, top!.id, "besucher-a", 1));
    await inTenant((tx) => voteReview(tx, tenant, top!.id, "besucher-a", 1));
    await inTenant((tx) => voteReview(tx, tenant, top!.id, "besucher-b", 1));
    await inTenant((tx) => voteReview(tx, tenant, top!.id, "besucher-b", -1));
    const [voted] = await inTenant((tx) => listProductReviews(tx, product, { stars: 4 }));
    expect([voted!.helpfulUp, voted!.helpfulDown]).toEqual([1, 1]);
    // Relevanteste zuerst: die mit der Stimme
    const [first] = await inTenant((tx) => listProductReviews(tx, product, { sort: "hilfreich" }));
    expect(first!.id).toBe(top!.id);
  });

  it("Testbestellungen zählen als Kauf, solange der Shop nicht eröffnet ist", async () => {
    const tester = `tester-${run}@example.com`;
    await inTenant(async (tx) => {
      const shopId = (await tx.select().from(shops))[0]!.id;
      const variant = (await getProduct(tx, product))!.variants[0]!.id;
      const cartId = await createCart(tx, tenant, shopId);
      await addToCart(tx, tenant, cartId, variant, 1);
      const order = await placeOrder(tx, {
        tenantId: tenant,
        shopId,
        cartId,
        email: tester,
        phone: null,
        billingAddress: {
          name: "T",
          street: "A 1",
          postalCode: "10115",
          city: "Berlin",
          country: "DE",
        },
        shippingAddress: {
          name: "T",
          street: "A 1",
          postalCode: "10115",
          city: "Berlin",
          country: "DE",
        },
        paymentProvider: "prepayment",
        note: "",
        test: true,
        smallBusiness: false,
      });
      await markOrderPaid(tx, tenant, order.id);
    });
    expect(await inTenant((tx) => boughtProduct(tx, tester, product))).toBe(true);
    await inTenant((tx) => tx.update(shops).set({ status: "live" }));
    expect(await inTenant((tx) => boughtProduct(tx, tester, product))).toBe(false);
    expect(await inTenant((tx) => boughtProduct(tx, buyer, product))).toBe(true);
  });

  it("Nachladen: gleiche Werte liefern in jeder Sortierung jede Bewertung genau einmal", async () => {
    const userId = randomUUID();
    await app
      .insert(user)
      .values({ id: userId, name: "rev-s", email: `rev-s-${run}@wawisys.test` });
    const paging = await createTenant(app, {
      ownerUserId: userId,
      companyName: "Seiten GmbH",
      slug: `rev-s-${run}`,
    });
    try {
      const sorted = Array.from({ length: 12 }, () => randomUUID())
        .sort()
        .reverse();
      // Gemischt schreiben: weder Tabelle noch Index (vor- oder rückwärts) passen zufällig zur ID
      const mixed = [...sorted.filter((_, i) => i % 2), ...sorted.filter((_, i) => i % 2 === 0)];
      const publishedAt = new Date("2026-12-29T20:00:00.000Z");
      await withTenant(app, paging, async (tx) => {
        await tx.insert(reviews).values(
          mixed.map((id) => ({
            id,
            tenantId: paging,
            email: `${id}@example.com`,
            name: "Erika Mustermann",
            rating: 5,
            body: "Schnell geliefert.",
            status: "published" as const,
            publishedAt,
          })),
        );
        for (const sort of ["relevant", "neueste", "beste", "schlechteste", "hilfreich"] as const) {
          const ids: string[] = [];
          for (let offset = 0; offset < 12; offset += 5)
            ids.push(
              ...(await listProductReviews(tx, null, { sort, limit: 5, offset })).map((r) => r.id),
            );
          expect(ids, sort).toEqual(sorted);
        }
      });
    } finally {
      await owner.delete(tenants).where(eq(tenants.id, paging));
    }
  });
});
