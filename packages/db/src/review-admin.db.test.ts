import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { saveProduct } from "./queries/catalog.js";
import { createCustomer, deleteCustomer } from "./queries/customers.js";
import {
  ANONYMIZED_NAME,
  bulkReviewAction,
  confirmReview,
  listProductReviews,
  listReviews,
  replyToReview,
  reviewReplyContext,
  reviewTags,
  saveReviewSettings,
  submitReview,
  takeReviewNotices,
  type ReviewSettings,
} from "./queries/reviews.js";
import {
  answerFilters,
  deleteReviewQuestion,
  questionsForProduct,
  ReviewQuestionError,
  saveReviewQuestion,
} from "./queries/review-questions.js";
import {
  decideReports,
  openReportsFor,
  reportedReviewCount,
  reportMailContext,
  reportReview,
} from "./queries/review-reports.js";
import { createTenant } from "./queries/tenants.js";
import {
  categories,
  jobs,
  products,
  reviewMedia,
  reviewReports,
  reviews,
  tenants,
  user,
} from "./schema/index.js";

/* Bewertungen verwalten (Phase R3): Filter, Massenaktionen, Antwort, Hinweise, Kunde löschen. */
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
let schal = "";
let muetze = "";

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
const settings = (s: Partial<ReviewSettings> = {}) =>
  inTenant((tx) =>
    saveReviewSettings(tx, tenant, {
      enabled: true,
      whoCanReview: "everyone",
      publish: "instant",
      notifyMerchant: true,
      ...s,
    }),
  );

/** Bewertung abgeben und gleich bestätigen */
async function review(
  input: {
    product?: string;
    email: string;
    rating: number;
    body?: string;
    answers?: { questionId: string; value: string }[];
  },
  photos = 0,
) {
  const { id } = await inTenant((tx) =>
    submitReview(
      tx,
      tenant,
      {
        productId: input.product ?? schal,
        variantLabel: "",
        email: input.email,
        name: "Erika Mustermann",
        rating: input.rating,
        title: "",
        body: input.body ?? "Ganz ordentlich, würde ich wieder kaufen.",
        answers: input.answers,
      },
      Array.from({ length: photos }, (_, i) => ({
        basePath: `reviews/x/${run}-${i}`,
        widths: [320],
        width: 800,
        height: 600,
      })),
    ),
  );
  const [job] = await inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(
        and(
          sql`${jobs.payload} ->> 'reviewId' = ${id}`,
          sql`${jobs.payload} ->> 'template' = 'review_confirm'`,
        ),
      ),
  );
  await inTenant((tx) => confirmReview(tx, job!.payload.token as string));
  return id;
}

const mailJobs = (template: string) =>
  inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.type, "mail"), sql`${jobs.payload} ->> 'template' = ${template}`)),
  );

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "rev", email: `radm-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Verwalten GmbH",
    slug: `radm-${run}`,
  });
  await inTenant(async (tx) => {
    const product = (title: string, sku: string) =>
      saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId: null,
        active: true,
        options: [],
        variants: [{ optionValues: {}, sku, ean: null, priceGross: 1990, taxRate: 19 }],
      });
    schal = await product("Schal", `S-${run}`);
    muetze = await product("Mütze", `M-${run}`);
  });
  await settings();
});

afterAll(async () => {
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Bewertungen verwalten", () => {
  it("Hinweis: 1–3 Sterne sofort, sonst ein Job für die Tagesübersicht", async () => {
    const bad = await review({ email: `a-${run}@example.com`, rating: 2 });
    await review({ email: `b-${run}@example.com`, rating: 5 });
    await review({ email: `c-${run}@example.com`, rating: 4, product: muetze });
    const notices = await mailJobs("review_notice");
    expect(notices.map((j) => j.payload.reviewId)).toEqual([bad]);
    const digests = await mailJobs("review_digest");
    expect(digests).toHaveLength(1);
    expect(digests[0]!.runAfter.getTime()).toBeGreaterThan(Date.now());

    // Sofort-Hinweis nimmt nur die eine, die Übersicht den Rest – danach ist nichts mehr offen
    expect((await inTenant((tx) => takeReviewNotices(tx, bad))).map((n) => n.id)).toEqual([bad]);
    const rest = await inTenant((tx) => takeReviewNotices(tx, null));
    expect(rest.map((n) => n.rating).sort()).toEqual([4, 5]);
    expect(await inTenant((tx) => takeReviewNotices(tx, null))).toEqual([]);

    // Ohne Hinweis: kein Job, gilt gleich als gemeldet
    await settings({ notifyMerchant: false });
    await review({ email: `d-${run}@example.com`, rating: 1, product: muetze });
    expect(await mailJobs("review_notice")).toHaveLength(1);
    expect(await inTenant((tx) => takeReviewNotices(tx, null))).toEqual([]);
    await settings();
  });

  it("Filter nach Sternen, Artikel, Foto, Suche und Schlagwort; Massenaktionen", async () => {
    const withPhoto = await review(
      { email: `e-${run}@example.com`, rating: 3, body: "Kratzt etwas am Hals." },
      1,
    );
    expect((await inTenant((tx) => listReviews(tx, { stars: 2 }))).map((r) => r.rating)).toEqual([
      2,
    ]);
    expect(await inTenant((tx) => listReviews(tx, { productId: muetze }))).toHaveLength(2);
    expect((await inTenant((tx) => listReviews(tx, { photos: true }))).map((r) => r.id)).toEqual([
      withPhoto,
    ]);
    expect((await inTenant((tx) => listReviews(tx, { query: "kratzt" }))).map((r) => r.id)).toEqual(
      [withPhoto],
    );
    // Platzhalter in der Suche gelten wörtlich
    expect(await inTenant((tx) => listReviews(tx, { query: "%" }))).toHaveLength(0);

    const schalIds = (await inTenant((tx) => listReviews(tx, { productId: schal }))).map(
      (r) => r.id,
    );
    expect(schalIds).toHaveLength(3);
    const tagged = await inTenant((tx) =>
      bulkReviewAction(tx, schalIds, { kind: "addTag", tag: " Größe " }),
    );
    expect(tagged.count).toBe(3);
    // Doppelt vergeben zählt nicht
    expect(
      (await inTenant((tx) => bulkReviewAction(tx, schalIds, { kind: "addTag", tag: "Größe" })))
        .count,
    ).toBe(0);
    expect(await inTenant((tx) => reviewTags(tx))).toEqual(["Größe"]);
    expect(await inTenant((tx) => listReviews(tx, { tag: "Größe" }))).toHaveLength(3);

    await expect(
      inTenant((tx) => bulkReviewAction(tx, schalIds, { kind: "hide", reason: " " })),
    ).rejects.toThrow("Grund");
    const hidden = await inTenant((tx) =>
      bulkReviewAction(tx, schalIds.slice(0, 2), { kind: "hide", reason: "Werbung oder Spam" }),
    );
    expect(hidden.count).toBe(2);
    expect(await inTenant((tx) => listReviews(tx, { status: "hidden" }))).toHaveLength(2);
    await inTenant((tx) => bulkReviewAction(tx, schalIds.slice(0, 2), { kind: "publish" }));
    expect(await inTenant((tx) => listReviews(tx, { status: "hidden" }))).toHaveLength(0);

    await inTenant((tx) => bulkReviewAction(tx, schalIds, { kind: "removeTag", tag: "Größe" }));
    expect(await inTenant((tx) => reviewTags(tx))).toEqual([]);

    // Löschen gibt die Fotos zum Entfernen zurück
    const deleted = await inTenant((tx) => bulkReviewAction(tx, [withPhoto], { kind: "delete" }));
    expect(deleted).toMatchObject({ count: 1, removed: [{ basePath: `reviews/x/${run}-0` }] });
    expect(await inTenant((tx) => tx.select().from(reviewMedia))).toHaveLength(0);
  });

  it("öffentliche Antwort: im Shop sichtbar, Mail nur mit Häkchen, leer entfernt sie", async () => {
    const id = await review({ email: `f-${run}@example.com`, rating: 2, product: muetze });
    const before = (await mailJobs("review_reply")).length;
    await expect(
      inTenant((tx) => replyToReview(tx, id, "x".repeat(2001), { notify: true })),
    ).rejects.toThrow("höchstens");
    expect(
      await inTenant((tx) =>
        replyToReview(tx, id, "  Danke, wir tauschen gern um.  ", { notify: true }),
      ),
    ).toBe("saved");
    const shown = (await inTenant((tx) => listProductReviews(tx, muetze))).find((r) => r.id === id);
    expect(shown).toMatchObject({ reply: "Danke, wir tauschen gern um." });
    expect(shown!.repliedAt).toBeInstanceOf(Date);
    expect(await mailJobs("review_reply")).toHaveLength(before + 1);
    expect(await inTenant((tx) => reviewReplyContext(tx, id))).toMatchObject({
      email: `f-${run}@example.com`,
      reply: "Danke, wir tauschen gern um.",
      productSlug: "muetze",
    });

    await inTenant((tx) => replyToReview(tx, id, "Geändert.", { notify: false }));
    expect(await mailJobs("review_reply")).toHaveLength(before + 1);
    expect(await inTenant((tx) => replyToReview(tx, id, "  ", { notify: true }))).toBe("removed");
    expect(await inTenant((tx) => reviewReplyContext(tx, id))).toBeNull();
    expect(
      await inTenant((tx) => listReviews(tx, { unanswered: true, productId: muetze })),
    ).toHaveLength(3);
  });

  it("Kunde löschen anonymisiert seine Bewertungen und löscht unbestätigte", async () => {
    const email = `geloescht-${run}@example.com`;
    // So eingetippt, wie es im Formular kam – der Abgleich ignoriert Groß und klein
    const kept = await review({ email: `Geloescht-${run}@example.com`, rating: 4 });
    // Eine zweite, nicht bestätigte Bewertung mit Foto
    await inTenant((tx) =>
      submitReview(
        tx,
        tenant,
        {
          productId: muetze,
          variantLabel: "",
          email,
          name: "Gerd Gelöscht",
          rating: 5,
          title: "",
          body: "Noch nicht bestätigt, bitte löschen.",
        },
        [{ basePath: `reviews/x/${run}-u`, widths: [320], width: 10, height: 10 }],
      ),
    );
    const customer = await inTenant((tx) =>
      createCustomer(tx, tenant, {
        email,
        firstName: "Gerd",
        lastName: "Gelöscht",
        company: null,
        phone: null,
        billingAddress: null,
        shippingAddress: null,
        note: "",
      }),
    );
    const { removed } = await inTenant((tx) => deleteCustomer(tx, customer.id));
    expect(removed.map((r) => r.basePath)).toEqual([`reviews/x/${run}-u`]);
    const [row] = await inTenant((tx) => tx.select().from(reviews).where(eq(reviews.id, kept)));
    expect(row).toMatchObject({ name: ANONYMIZED_NAME, status: "published" });
    expect(row!.email).not.toContain("geloescht");
    expect(
      await inTenant((tx) =>
        tx
          .select()
          .from(reviews)
          .where(sql`${reviews.email} ilike ${`%geloescht-${run}%`}`),
      ),
    ).toHaveLength(0);
    // Anonymisierte Bewertung: Antwort ja, Mail nein
    const before = (await mailJobs("review_reply")).length;
    await inTenant((tx) => replyToReview(tx, kept, "Danke!", { notify: true }));
    expect(await mailJobs("review_reply")).toHaveLength(before);
    expect(await inTenant((tx) => reviewReplyContext(tx, kept))).toBeNull();
  });

  it("Melden: nur veröffentlichte, Hinweis an den Händler, Entscheidung mit Mail an den Melder", async () => {
    const id = await review({ email: `g-${run}@example.com`, rating: 1, product: muetze });
    const report = (email: string | null) =>
      inTenant((tx) =>
        reportReview(tx, tenant, id, {
          reason: "Werbung oder Spam",
          details: "Verlinkt auf einen anderen Shop.",
          name: "",
          email,
        }),
      );
    expect(await report(`Melder-${run}@example.com`)).toBe("reported");
    // Dieselbe Adresse zählt nur einmal, solange offen
    expect(await report(`melder-${run}@example.com`)).toBe("duplicate");
    expect(await report(null)).toBe("reported");
    expect(await mailJobs("review_report")).toHaveLength(2);
    expect(await inTenant((tx) => reportedReviewCount(tx))).toBe(1);
    expect((await inTenant((tx) => openReportsFor(tx, [id]))).get(id)).toHaveLength(2);
    expect((await inTenant((tx) => listReviews(tx, { reported: true }))).map((r) => r.id)).toEqual([
      id,
    ]);

    await expect(
      inTenant((tx) => decideReports(tx, id, { action: "keep", note: " " })),
    ).rejects.toThrow("begründen");
    expect(
      await inTenant((tx) => decideReports(tx, id, { action: "keep", note: "Sachliche Kritik." })),
    ).toBe(2);
    expect(await inTenant((tx) => reportedReviewCount(tx))).toBe(0);
    const decisions = await mailJobs("review_report_decision");
    expect(decisions).toHaveLength(1);
    expect(
      await inTenant((tx) => reportMailContext(tx, decisions[0]!.payload.reportId as string)),
    ).toMatchObject({
      status: "kept",
      decision: "Sachliche Kritik.",
      email: `melder-${run}@example.com`,
    });
    // Nichts mehr offen
    await expect(
      inTenant((tx) => decideReports(tx, id, { action: "hide", reason: "Werbung oder Spam" })),
    ).rejects.toThrow("keine Meldung offen");

    // Neue Meldung → verbergen
    await report(null);
    await inTenant((tx) => decideReports(tx, id, { action: "hide", reason: "Werbung oder Spam" }));
    const [row] = await inTenant((tx) => tx.select().from(reviews).where(eq(reviews.id, id)));
    expect(row).toMatchObject({ status: "hidden", flag: "Werbung oder Spam" });
    // Verborgene kann man nicht melden
    await expect(report(null)).rejects.toThrow("gibt es nicht mehr");
    expect(
      (
        await inTenant((tx) =>
          tx.select().from(reviewReports).where(eq(reviewReports.reviewId, id)),
        )
      )
        .map((r) => r.status)
        .sort(),
    ).toEqual(["hidden", "kept", "kept"]);
  });

  it("eigene Fragen: je Kategorie, Antworten an der Bewertung, Filter im Shop", async () => {
    const [category] = await inTenant((tx) =>
      tx
        .insert(categories)
        .values({ tenantId: tenant, name: "Kleidung", slug: `kleidung-${run}` })
        .returning(),
    );
    await inTenant((tx) =>
      tx.update(products).set({ categoryId: category!.id }).where(eq(products.id, schal)),
    );
    const save = (
      input: Partial<Parameters<typeof saveReviewQuestion>[3]>,
      id: string | null = null,
    ) =>
      inTenant((tx) =>
        saveReviewQuestion(tx, tenant, id, {
          kind: "choice",
          label: "Passform",
          options: "Zu klein\nPasst\nZu groß",
          required: false,
          categoryIds: [],
          position: 0,
          active: true,
          ...input,
        }),
      );
    await expect(save({ options: "Nur eine" })).rejects.toThrow(ReviewQuestionError);
    const fit = await save({ categoryIds: [category!.id] });
    const recommend = await save({ kind: "scale", label: "Weiterempfehlen", position: 1 });
    const hidden = await save({ kind: "text", label: "Alter", active: false });

    expect((await inTenant((tx) => questionsForProduct(tx, schal))).map((q) => q.label)).toEqual([
      "Passform",
      "Weiterempfehlen",
    ]);
    // Mütze hat keine Kategorie: nur die Frage für alle
    expect((await inTenant((tx) => questionsForProduct(tx, muetze))).map((q) => q.id)).toEqual([
      recommend,
    ]);

    const small = await review({
      email: `h-${run}@example.com`,
      rating: 3,
      answers: [
        { questionId: fit, value: "Zu klein" },
        { questionId: recommend, value: "6" },
      ],
    });
    await review({
      email: `i-${run}@example.com`,
      rating: 5,
      answers: [{ questionId: fit, value: "Passt" }],
    });
    const shown = await inTenant((tx) =>
      listProductReviews(tx, schal, { answer: { questionId: fit, value: "Zu klein" } }),
    );
    expect(shown.map((r) => r.id)).toEqual([small]);
    expect(shown[0]!.answers).toEqual([
      { questionId: fit, label: "Passform", kind: "choice", value: "Zu klein" },
      { questionId: recommend, label: "Weiterempfehlen", kind: "scale", value: "6" },
    ]);
    expect(await inTenant((tx) => answerFilters(tx, schal))).toEqual([
      {
        questionId: fit,
        label: "Passform",
        options: [
          { value: "Zu klein", count: 1 },
          { value: "Passt", count: 1 },
        ],
      },
    ]);

    // Option gestrichen: alte Antworten zählen im Filter nicht mehr
    await save({ categoryIds: [category!.id], options: "Passt\nZu groß" }, fit);
    expect((await inTenant((tx) => answerFilters(tx, schal)))[0]!.options).toEqual([
      { value: "Passt", count: 1 },
    ]);
    // Löschen nimmt die Antworten mit
    await inTenant((tx) => deleteReviewQuestion(tx, fit));
    const after = await inTenant((tx) => listProductReviews(tx, schal));
    expect(after.find((r) => r.id === small)!.answers.map((a) => a.label)).toEqual([
      "Weiterempfehlen",
    ]);
    await inTenant((tx) => deleteReviewQuestion(tx, hidden));
  });
});
