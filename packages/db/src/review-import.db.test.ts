import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { saveProduct } from "./queries/catalog.js";
import { saveImportRef, saveRedirect } from "./queries/imports.js";
import {
  exportReviews,
  importedReviewRefs,
  importReview,
  matchReviewProducts,
  type ReviewImportItem,
} from "./queries/review-import.js";
import { listProductReviews, productReviewSummary } from "./queries/reviews.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, products, reviewMedia, tenants, user } from "./schema/index.js";

/* Bewertungs-Umzug (Phase R3, Schritt 3): Artikel zuordnen, übernehmen, exportieren. */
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
let schal = "";
let muetze = "";
let schalSlug = "";

const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);

const item = (over: Partial<ReviewImportItem> = {}): ReviewImportItem => ({
  row: 2,
  ref: `judgeme:h:${randomUUID()}`,
  product: { handle: schalSlug },
  rating: 4,
  title: "Warm",
  body: "Hält schön warm.",
  name: "Erika Mustermann",
  email: null,
  date: new Date("2023-03-04T10:00:00Z"),
  status: "published",
  flag: null,
  verified: false,
  reply: null,
  replyDate: null,
  pictures: [],
  ...over,
});

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "imp", email: `rimp-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Umzug GmbH",
    slug: `rimp-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Andere GmbH",
    slug: `rimp2-${run}`,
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
    const slugOf = async (id: string) =>
      (await tx.select({ slug: products.slug }).from(products).where(eq(products.id, id)))[0]!.slug;
    schal = await product("Merino-Schal", `S-${run}`);
    muetze = await product("Mütze", `M-${run}`);
    schalSlug = await slugOf(schal);
    await saveImportRef(tx, tenant, {
      provider: "shopify",
      kind: "product",
      externalId: "7001",
      internalId: muetze,
    });
    await saveRedirect(tx, tenant, {
      fromPath: "/products/alte-muetze",
      toPath: `/produkt/${await slugOf(muetze)}`,
      source: "shopify",
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Bewertungs-Umzug", () => {
  it("findet Artikel über alte Nummer, SKU, Handle, alte Adresse und eindeutigen Titel", async () => {
    const ids = await inTenant((tx) =>
      matchReviewProducts(
        tx,
        [
          { externalId: "7001" },
          { sku: `S-${run}` },
          { handle: schalSlug.toUpperCase() },
          { handle: "alte-muetze" },
          { title: "merino-schal" },
          { handle: "gibt-es-nicht", sku: "NEIN" },
          // Erst die alte Nummer, auch wenn die SKU auf etwas anderes zeigt
          { externalId: "7001", sku: `S-${run}` },
        ],
        ["shopify"],
      ),
    );
    expect(ids).toEqual([muetze, schal, schal, muetze, schal, null, muetze]);
    // Nummern aus einem anderen Shop-Umzug zählen nicht
    const woo = await inTenant((tx) =>
      matchReviewProducts(tx, [{ externalId: "7001" }], ["woocommerce"]),
    );
    expect(woo).toEqual([null]);
    // Mandantentrennung: die andere Firma sieht die Artikel nicht
    const foreign = await withTenant(app, other, (tx) =>
      matchReviewProducts(tx, [{ sku: `S-${run}` }, { externalId: "7001" }], []),
    );
    expect(foreign).toEqual([null, null]);
  });

  it("übernimmt mit Datum, Status, Antwort und Herkunft – ohne Mails, nicht doppelt", async () => {
    const jobsBefore = await inTenant((tx) => tx.select().from(jobs));
    const first = item({
      ref: `judgeme:h:${run}-1`,
      email: `kundin-${run}@example.com`,
      reply: "Danke dir!",
      replyDate: new Date("2023-03-05T09:00:00Z"),
      verified: true,
    });
    const image = { basePath: `reviews/x/${run}`, widths: [320, 640], width: 800, height: 600 };
    expect(
      await inTenant((tx) => importReview(tx, tenant, schal, first, "Judge.me", [image])),
    ).toBe("created");
    expect(await inTenant((tx) => importReview(tx, tenant, schal, first, "Judge.me"))).toBe(
      "exists",
    );
    // Dieselbe Adresse hat den Artikel schon bewertet – andere Kennung
    expect(
      await inTenant((tx) =>
        importReview(
          tx,
          tenant,
          schal,
          item({ email: `kundin-${run}@example.com`, ref: `judgeme:h:${run}-x` }),
          "Judge.me",
        ),
      ),
    ).toBe("email_taken");
    // Spam bleibt verborgen, offene warten auf Prüfung; ohne Adresse geht es auch
    await inTenant((tx) =>
      importReview(
        tx,
        tenant,
        schal,
        item({ status: "hidden", flag: "Werbung oder Spam", rating: 1 }),
        "Judge.me",
      ),
    );
    await inTenant((tx) =>
      importReview(tx, tenant, schal, item({ status: "pending" }), "Judge.me"),
    );
    await inTenant((tx) => importReview(tx, tenant, schal, item({ rating: 2 }), "Judge.me"));

    const shown = await inTenant((tx) => listProductReviews(tx, schal, { sort: "neueste" }));
    expect(shown).toHaveLength(2);
    const mine = shown.find((r) => r.reply)!;
    expect(mine).toMatchObject({
      importedFrom: "Judge.me",
      verified: true,
      reply: "Danke dir!",
      publishedAt: new Date("2023-03-04T10:00:00Z"),
      repliedAt: new Date("2023-03-05T09:00:00Z"),
    });
    expect(mine.media).toHaveLength(1);
    expect((await inTenant((tx) => productReviewSummary(tx, schal))).count).toBe(2);
    // Weder Bestätigungsmail noch Hinweis an den Händler
    expect(await inTenant((tx) => tx.select().from(jobs))).toHaveLength(jobsBefore.length);
    const refs = await inTenant((tx) =>
      importedReviewRefs(tx, [`judgeme:h:${run}-1`, `judgeme:h:${run}-nie`]),
    );
    expect([...refs]).toEqual([`judgeme:h:${run}-1`]);
  });

  it("exportiert alle bestätigten Bewertungen mit Artikel, SKU und Fotos", async () => {
    const rows = await inTenant((tx) => exportReviews(tx));
    expect(rows).toHaveLength(4);
    const withReply = rows.find((r) => r.reply)!;
    expect(withReply).toMatchObject({
      productSlug: schalSlug,
      sku: `S-${run}`,
      email: `kundin-${run}@example.com`,
      importedFrom: "Judge.me",
    });
    expect(withReply.media[0]).toMatchObject({ widths: [320, 640] });
    // Fotos gehören nur zur eigenen Bewertung
    const media = await inTenant((tx) => tx.select().from(reviewMedia));
    expect(rows.reduce((n, r) => n + r.media.length, 0)).toBe(media.length);
  });
});
