import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import { deleteCustomer } from "./queries/customers.js";
import { markOrderPaid, placeOrder, shipOrder } from "./queries/orders.js";
import {
  answerQuestion,
  confirmQuestion,
  hideQuestion,
  listProductQuestions,
  listQuestions,
  listQuestionsJson,
  productQuestionCount,
  QuestionError,
  questionForToken,
  questionStatusCounts,
  restoreQuestion,
  submitQuestion,
} from "./queries/product-questions.js";
import { getReviewJson, listFeedReviews, listReviewsJson } from "./queries/review-api.js";
import {
  countPageReviews,
  listPageReviews,
  reviewPageProducts,
  reviewPageSummary,
} from "./queries/review-pages.js";
import {
  markReviewRequestSent,
  prepareReviewRequestMail,
  reviewRequestForToken,
  submitRequestedReview,
} from "./queries/review-requests.js";
import {
  confirmReview,
  listProductReviews,
  listReviews,
  productReviewSummary,
  reviewForToken,
  saveReviewSettings,
  submitReview,
  takeReviewNotices,
  type ReviewSettings,
} from "./queries/reviews.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { createWebhookEndpoint } from "./queries/webhooks.js";
import {
  customers,
  jobs,
  productQuestions,
  products,
  reviewRequests,
  reviews,
  shops,
  tenants,
  user,
} from "./schema/index.js";

/* Sprint R4: Shopbewertungen, Kundenfragen, Seite „Alle Bewertungen“ – als App-Rolle. */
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
let shopId = "";
let product = "";
let variant = "";
let membersOnly = "";

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const settings = (s: Partial<ReviewSettings> = {}) =>
  inTenant((tx) =>
    saveReviewSettings(tx, tenant, {
      enabled: true,
      whoCanReview: "buyers",
      publish: "instant",
      notifyMerchant: true,
      requestsEnabled: true,
      requestDelayDays: 3,
      ...s,
    }),
  );
const address = {
  name: "Erika Muster",
  street: "A 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};

/** Bestellung des Artikels, bezahlt und versendet (mit Häkchen für die Bitte um Bewertung) */
async function shippedOrder(email: string) {
  return inTenant(async (tx) => {
    const cartId = await createCart(tx, tenant, shopId);
    await addToCart(tx, tenant, cartId, variant, 1);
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
      reviewConsent: true,
    });
    await markOrderPaid(tx, tenant, order.id);
    await shipOrder(tx, tenant, order.id, { carrier: null, trackingNumber: null });
    return order;
  });
}

/** Token aus dem eingereihten Mail-Job */
const tokenFor = async (key: "reviewId" | "questionId", id: string) => {
  const [job] = await inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(sql`${jobs.payload} ->> ${key} = ${id}`),
  );
  return job!.payload.token as string;
};

const mailJobs = (template: string, key: string, id: string) =>
  inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.type, "mail"),
          sql`${jobs.payload} ->> 'template' = ${template}`,
          sql`${jobs.payload} ->> ${key} = ${id}`,
        ),
      ),
  );

const hooks = (type: string) =>
  inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.type, "webhook"), sql`${jobs.payload} -> 'event' ->> 'type' = ${type}`)),
  );

async function shopReview(email: string, rating = 5, body = "Schnell geliefert, toll verpackt.") {
  const { id } = await inTenant((tx) =>
    submitReview(tx, tenant, {
      productId: null,
      variantLabel: "",
      email,
      name: "Max Kunde",
      rating,
      title: "",
      body,
    }),
  );
  const outcome = await inTenant(async (tx) => confirmReview(tx, await tokenFor("reviewId", id)));
  return { id, outcome };
}

beforeAll(async () => {
  await runMigrations(owner);
  const make = async (slug: string) => {
    const userId = randomUUID();
    await app.insert(user).values({ id: userId, name: "r4", email: `${slug}@wawisys.test` });
    return createTenant(app, { ownerUserId: userId, companyName: "R4 GmbH", slug });
  };
  tenant = await make(`r4-${run}`);
  other = await make(`r4b-${run}`);
  await inTenant(async (tx) => {
    shopId = (await tx.select().from(shops))[0]!.id;
    product = await saveProduct(tx, tenant, {
      title: "Teekanne",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `TK-${run}`, ean: null, priceGross: 2990, taxRate: 19 }],
    });
    variant = (await getProduct(tx, product))!.variants[0]!.id;
    await bookStock(tx, tenant, { variantId: variant, quantity: 50, reason: "receipt" });
    membersOnly = await saveProduct(tx, tenant, {
      title: "Mitgliederkanne",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [{ optionValues: {}, sku: `MK-${run}`, ean: null, priceGross: 990, taxRate: 19 }],
    });
    await tx.update(products).set({ membersOnly: true }).where(eq(products.id, membersOnly));
    await createWebhookEndpoint(tx, tenant, {
      url: "https://example.com/hook",
      events: ["review.created", "question.created", "question.answered"],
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

describe("Shopbewertungen", () => {
  it("nur Käufer: ohne Bestellung abgelehnt, mit Bestellung verifiziert und eine je Adresse", async () => {
    const stranger = await shopReview(`fremd-${run}@example.com`);
    expect(stranger.outcome).toMatchObject({ outcome: "not_buyer", productSlug: null });
    expect(
      await inTenant((tx) => tx.select().from(reviews).where(eq(reviews.id, stranger.id))),
    ).toHaveLength(0);

    const email = `kaeufer-${run}@example.com`;
    await shippedOrder(email);
    const first = await shopReview(email, 4);
    expect(first.outcome).toMatchObject({ outcome: "published", productSlug: null });
    const second = await shopReview(email, 5, "Beim zweiten Mal noch schneller.");
    expect(second.outcome.outcome).toBe("published");
    // Die neue ersetzt die alte – eine Shopbewertung je Adresse
    const mine = await inTenant((tx) =>
      tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.email, email), sql`${reviews.productId} is null`)),
    );
    expect(mine.map((r) => r.id)).toEqual([second.id]);
    expect(mine[0]).toMatchObject({ verified: true, status: "published", rating: 5 });

    // Zählt nicht bei den Artikeln, wohl aber bei den Shopbewertungen
    expect((await inTenant((tx) => productReviewSummary(tx, product))).count).toBe(0);
    expect(await inTenant((tx) => productReviewSummary(tx, null))).toMatchObject({
      count: 1,
      average: 5,
    });
    const shown = await inTenant((tx) => listProductReviews(tx, null));
    expect(shown.map((r) => r.id)).toEqual([second.id]);
  });

  it("erscheint im Admin, im JSON mit type shop, aber nicht im Google-Feed", async () => {
    const email = `admin-${run}@example.com`;
    await shippedOrder(email);
    const { id } = await shopReview(email, 2, "Paket kam beschädigt an.");
    const admin = await inTenant((tx) => listReviews(tx, { kind: "shop" }));
    expect(admin.find((r) => r.id === id)).toMatchObject({ productId: null, productTitle: null });
    expect(
      (await inTenant((tx) => listReviews(tx, { kind: "product" }))).some((r) => r.id === id),
    ).toBe(false);
    expect(await inTenant((tx) => getReviewJson(tx, id))).toMatchObject({
      type: "shop",
      product: null,
      rating: 2,
    });
    expect(
      (await inTenant((tx) => listReviewsJson(tx, { kind: "shop" }))).some((r) => r.id === id),
    ).toBe(true);
    expect((await inTenant((tx) => listFeedReviews(tx))).some((r) => r.id === id)).toBe(false);
    // Hinweis an den Händler (2 Sterne sofort) funktioniert ohne Artikel
    const notices = await inTenant((tx) => takeReviewNotices(tx, id));
    expect(notices).toMatchObject([{ id, productTitle: null }]);
    // Bestätigungsseite: ohne Artikel
    const { id: open } = await inTenant((tx) =>
      submitReview(tx, tenant, {
        productId: null,
        variantLabel: "",
        email,
        name: "Max",
        rating: 3,
        title: "",
        body: "Noch nicht bestätigt.",
      }),
    );
    const token = await tokenFor("reviewId", open);
    expect(await inTenant((tx) => reviewForToken(tx, token))).toMatchObject({
      productTitle: null,
      productSlug: null,
    });
  });

  it("über die Bitte um Bewertung: freiwillig, ohne Dankeschön, erledigt die Anfrage nicht", async () => {
    const email = `anfrage-${run}@example.com`;
    const order = await shippedOrder(email);
    const [request] = await inTenant((tx) =>
      tx.select().from(reviewRequests).where(eq(reviewRequests.orderId, order.id)),
    );
    const mail = await inTenant((tx) => prepareReviewRequestMail(tx, request!.id, 1));
    await inTenant((tx) => markReviewRequestSent(tx, tenant, request!.id, 1));
    const before = await inTenant((tx) => reviewRequestForToken(tx, mail!.token));
    expect(before).toMatchObject({ shopReviewed: false });

    const result = await inTenant((tx) =>
      submitRequestedReview(tx, tenant, mail!.token, {
        productId: null,
        name: "Erika Muster",
        rating: 5,
        title: "",
        body: "Alles bestens, gerne wieder.",
      }),
    );
    expect(result).toMatchObject({ outcome: "published", thanksCode: null });
    const after = await inTenant((tx) => reviewRequestForToken(tx, mail!.token));
    expect(after).toMatchObject({ shopReviewed: true });
    const [state] = await inTenant((tx) =>
      tx.select().from(reviewRequests).where(eq(reviewRequests.id, request!.id)),
    );
    expect(state!.status).toBe("sent");
    const [saved] = await inTenant((tx) =>
      tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.email, email), sql`${reviews.productId} is null`)),
    );
    expect(saved).toMatchObject({ source: "request", verified: true, incentivized: false });
  });
});

describe("Kundenfragen", () => {
  it("fragen → bestätigen → Hinweis an den Händler → antworten → Mail und im Shop", async () => {
    const email = `frage-${run}@example.com`;
    const { id } = await inTenant((tx) =>
      submitQuestion(tx, tenant, {
        productId: product,
        email: `  ${email.toUpperCase()} `,
        name: " Erika Mustermann ",
        question: "Passt die Kanne in die Spülmaschine?",
      }),
    );
    // Unbestätigt: nirgends zu sehen
    expect((await inTenant((tx) => listQuestions(tx))).some((q) => q.id === id)).toBe(false);
    expect(await inTenant((tx) => productQuestionCount(tx, product))).toBe(0);
    expect(await mailJobs("question_confirm", "questionId", id)).toHaveLength(1);

    const token = await tokenFor("questionId", id);
    expect(await inTenant((tx) => questionForToken(tx, token))).toMatchObject({
      productTitle: "Teekanne",
      question: "Passt die Kanne in die Spülmaschine?",
    });
    expect(await inTenant((tx) => confirmQuestion(tx, token))).toEqual({
      productSlug: expect.any(String),
    });
    // Zweites Bestätigen geht nicht
    expect(await inTenant((tx) => confirmQuestion(tx, token))).toBeNull();
    expect(await mailJobs("question_notice", "questionId", id)).toHaveLength(1);
    expect((await hooks("question.created")).length).toBeGreaterThan(0);

    const [open] = await inTenant((tx) => listQuestions(tx, { status: "open" }));
    expect(open).toMatchObject({ id, email, name: "Erika Mustermann", productTitle: "Teekanne" });
    // Offen: noch nicht im Shop
    expect(await inTenant((tx) => listProductQuestions(tx, product))).toEqual([]);

    expect(await inTenant((tx) => answerQuestion(tx, id, "Ja, bis 60 °C.", { notify: true }))).toBe(
      "answered",
    );
    expect(await mailJobs("question_answer", "questionId", id)).toHaveLength(1);
    const shown = await inTenant((tx) => listProductQuestions(tx, product));
    expect(shown).toMatchObject([
      {
        id,
        displayName: "Erika M.",
        question: "Passt die Kanne in die Spülmaschine?",
        answer: "Ja, bis 60 °C.",
      },
    ]);
    expect(await inTenant((tx) => productQuestionCount(tx, product))).toBe(1);
    const answered = await hooks("question.answered");
    expect(
      answered.some(
        (h) =>
          (h.payload.event as { data: { question: { id: string; status: string } } }).data.question
            .id === id,
      ),
    ).toBe(true);

    // Antwort ändern: keine zweite Mail; leeren: wieder offen, nicht mehr im Shop
    await inTenant((tx) => answerQuestion(tx, id, "Ja, bis 65 °C.", { notify: true }));
    expect(await mailJobs("question_answer", "questionId", id)).toHaveLength(1);
    expect(await inTenant((tx) => answerQuestion(tx, id, " ", { notify: true }))).toBe("removed");
    expect(await inTenant((tx) => listProductQuestions(tx, product))).toEqual([]);
    expect((await inTenant((tx) => questionStatusCounts(tx))).open).toBeGreaterThanOrEqual(1);

    // Verbergen braucht einen Grund; wieder zeigen
    await expect(inTenant((tx) => hideQuestion(tx, id, " "))).rejects.toBeInstanceOf(QuestionError);
    await inTenant((tx) => answerQuestion(tx, id, "Ja.", { notify: false }));
    await inTenant((tx) => hideQuestion(tx, id, "Werbung oder Spam"));
    expect(await inTenant((tx) => listProductQuestions(tx, product))).toEqual([]);
    await inTenant((tx) => restoreQuestion(tx, id));
    expect(await inTenant((tx) => listProductQuestions(tx, product))).toHaveLength(1);
  });

  it("markiert Links, anonymisiert beim Löschen des Kunden und trennt Mandanten", async () => {
    const email = `link-${run}@example.com`;
    const { id } = await inTenant((tx) =>
      submitQuestion(tx, tenant, {
        productId: product,
        email,
        name: "Spam Bot",
        question: "Billig kaufen auf https://example.com jetzt",
      }),
    );
    await inTenant(async (tx) => confirmQuestion(tx, await tokenFor("questionId", id)));
    const [q] = await inTenant((tx) =>
      tx.select().from(productQuestions).where(eq(productQuestions.id, id)),
    );
    expect(q!.flag).toBe("Link oder E-Mail-Adresse");

    // Andere Firma sieht nichts und kann nicht antworten
    expect(await withTenant(app, other, (tx) => listQuestions(tx))).toEqual([]);
    await expect(
      withTenant(app, other, (tx) => answerQuestion(tx, id, "Fremd", { notify: false })),
    ).rejects.toBeInstanceOf(QuestionError);

    // Aus der Bestellung entsteht der Kunde
    await shippedOrder(email);
    const customerId = await inTenant(async (tx) => {
      const [row] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.email, email));
      return row!.id;
    });
    await inTenant((tx) => deleteCustomer(tx, customerId));
    const [json] = await inTenant((tx) => listQuestionsJson(tx, { ids: [id] }));
    expect(json).toMatchObject({ id, email: null, name: "Ehemaliger Kunde" });
  });
});

describe("Seite „Alle Bewertungen“", () => {
  it("Artikel: nur sichtbare Artikel, Filter nach Sternen und Artikel, Seiten", async () => {
    await settings({ whoCanReview: "everyone" });
    const add = async (productId: string, rating: number) => {
      const { id } = await inTenant((tx) =>
        submitReview(tx, tenant, {
          productId,
          variantLabel: "",
          email: `seite-${randomUUID().slice(0, 6)}@example.com`,
          name: "Kim Lee",
          rating,
          title: "",
          body: "Gut verarbeitet und hübsch.",
        }),
      );
      await inTenant(async (tx) => confirmReview(tx, await tokenFor("reviewId", id)));
      return id;
    };
    const five = await add(product, 5);
    const three = await add(product, 3);
    const hiddenOne = await add(membersOnly, 5);

    const summary = await inTenant((tx) => reviewPageSummary(tx, "product"));
    expect(summary.count).toBe(2);
    expect(summary.distribution).toEqual([1, 0, 1, 0, 0]);
    const all = await inTenant((tx) => listPageReviews(tx, { kind: "product" }));
    expect(all.map((r) => r.id).sort()).toEqual([five, three].sort());
    expect(all.some((r) => r.id === hiddenOne)).toBe(false);
    expect(all[0]!.product).toMatchObject({ title: "Teekanne" });

    const onlyThree = await inTenant((tx) => listPageReviews(tx, { kind: "product", stars: 3 }));
    expect(onlyThree.map((r) => r.id)).toEqual([three]);
    expect(await inTenant((tx) => countPageReviews(tx, { kind: "product", stars: 3 }))).toBe(1);
    expect(
      await inTenant((tx) => countPageReviews(tx, { kind: "product", productId: membersOnly })),
    ).toBe(0);
    const page2 = await inTenant((tx) =>
      listPageReviews(tx, { kind: "product", limit: 1, offset: 1 }),
    );
    expect(page2).toHaveLength(1);
    expect(await inTenant((tx) => reviewPageProducts(tx))).toEqual([
      { id: product, title: "Teekanne", count: 2 },
    ]);

    const shop = await inTenant((tx) => listPageReviews(tx, { kind: "shop" }));
    expect(shop.length).toBeGreaterThan(0);
    expect(shop.every((r) => r.product === null)).toBe(true);
    expect(await inTenant((tx) => countPageReviews(tx, { kind: "shop" }))).toBe(shop.length);
    await settings();
  });
});
