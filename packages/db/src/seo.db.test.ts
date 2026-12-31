import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { createCategory, getCategory, setCategoryTexts } from "./queries/catalog.js";
import { saveContentPage, setContentStatus } from "./queries/content.js";
import { seoOverview, setAiCrawlers, setSeoFields, setSiteVerification } from "./queries/seo.js";
import { createTenant } from "./queries/tenants.js";
import { productImages, products, tenants, user } from "./schema/index.js";
import { checkSeo } from "./seo-rules.js";

/* SEO-Bereich: Übersicht aller Seiten, eigene Titel und Beschreibungen, nur im eigenen Mandanten */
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

async function tenant(label: string) {
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const id = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(id);
  return id;
}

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

describe("SEO-Übersicht", () => {
  it("listet Startseite, Kategorien, aktive Artikel und veröffentlichte Seiten", async () => {
    const t = await tenant("seo");
    const { overview, productId } = await withTenant(app, t, async (tx) => {
      await createCategory(tx, t, "Salze");
      const [product] = await tx
        .insert(products)
        .values({ tenantId: t, title: "Bergkernsalz", slug: "bergkernsalz", description: "Grob." })
        .returning({ id: products.id });
      await tx.insert(products).values({
        tenantId: t,
        title: "Alt",
        slug: "alt",
        active: false,
      });
      await tx.insert(productImages).values({
        tenantId: t,
        productId: product!.id,
        basePath: "tenants/x/a",
        widths: [400],
        width: 400,
        height: 400,
      });
      const page = await saveContentPage(tx, t, {
        kind: "page",
        title: "Über uns",
        body: "Wir lieben Salz. ![](/media/a.webp)",
        status: "draft",
      });
      await setContentStatus(tx, [page.id], "published");
      await saveContentPage(tx, t, { kind: "page", title: "Entwurf", body: "", status: "draft" });
      return { overview: await seoOverview(tx), productId: product!.id };
    });
    expect(overview!.entries.map((e) => `${e.kind} ${e.path}`)).toEqual([
      `home /`,
      "category /kategorie/salze",
      "product /produkt/bergkernsalz",
      "page /ueber-uns",
    ]);
    const product = overview!.entries.find((e) => e.id === productId)!;
    expect(product).toMatchObject({ words: 1, imagesWithoutAlt: 1, autoDescription: "Grob." });
    const page = overview!.entries.find((e) => e.kind === "page")!;
    expect(page).toMatchObject({ words: 3, imagesWithoutAlt: 1 });
    const checks = checkSeo(overview!.entries, overview!.shopName).map((f) => f.check);
    expect(checks).toEqual(
      expect.arrayContaining(["thinContent", "imageAlt", "descriptionMissing"]),
    );
  });

  it("eigene Felder speichern – fremde Mandanten sehen und ändern nichts", async () => {
    const a = await tenant("seo-a");
    const b = await tenant("seo-b");
    const { shopId, categoryId } = await withTenant(app, a, async (tx) => ({
      shopId: (await seoOverview(tx))!.shopId,
      categoryId: (await createCategory(tx, a, "Kräuter")).id,
    }));
    const fields = {
      seoTitle: "Kräutersalz kaufen",
      seoDescription: "Frische Kräuter.",
      seoKeyword: "kräutersalz",
    };
    expect(await withTenant(app, b, (tx) => setSeoFields(tx, "category", categoryId, fields))).toBe(
      false,
    );
    expect(await withTenant(app, b, (tx) => setSeoFields(tx, "home", shopId, fields))).toBe(false);
    expect(await withTenant(app, a, (tx) => setSeoFields(tx, "category", categoryId, fields))).toBe(
      true,
    );
    expect(
      await withTenant(app, a, (tx) =>
        setSeoFields(tx, "home", shopId, {
          seoTitle: "Kräuter & Salz",
          seoDescription: "",
          seoKeyword: "",
        }),
      ),
    ).toBe(true);
    // Teil-Update (Claude): nur FAQ ändern, Titel bleibt
    const faq = [
      { q: "Wie würzt man mit Kräutersalz?", a: "Sparsam zum Schluss über das Gericht streuen." },
    ];
    expect(
      await withTenant(app, a, (tx) => setSeoFields(tx, "category", categoryId, { seoFaq: faq })),
    ).toBe(true);
    const overview = await withTenant(app, a, (tx) => seoOverview(tx));
    expect(overview!.entries.find((e) => e.kind === "category")).toMatchObject({ ...fields, faq });
    expect(overview!.aiCrawlers).toBe(true);
    await withTenant(app, a, (tx) => setAiCrawlers(tx, false));
    expect((await withTenant(app, a, (tx) => seoOverview(tx)))!.aiCrawlers).toBe(false);
    // Bestätigungs-Tags: gespeichert je Mandant, leere Codes fallen weg
    expect(overview!.siteVerification).toEqual({});
    await withTenant(app, a, (tx) =>
      setSiteVerification(tx, { google: "Ab12_cd-EF34gh", bing: "" }),
    );
    expect((await withTenant(app, a, (tx) => seoOverview(tx)))!.siteVerification).toEqual({
      google: "Ab12_cd-EF34gh",
    });
    expect(overview!.entries[0]).toMatchObject({ kind: "home", seoTitle: "Kräuter & Salz" });
    // Seite als falsche Art: kein Treffer
    expect(await withTenant(app, a, (tx) => setSeoFields(tx, "post", categoryId, fields))).toBe(
      false,
    );
  });
});

describe("Kategorietext (Sprint Q11)", () => {
  it("speichert Einleitung und Text, zählt für das Hauptkeyword – nur im eigenen Mandanten", async () => {
    const t = await tenant("kattext");
    const other = await tenant("kattext-fremd");
    const category = await withTenant(app, t, (tx) => createCategory(tx, t, "Kräutertee"));
    await withTenant(app, t, (tx) =>
      setSeoFields(tx, "category", category.id, { seoKeyword: "Bio Kräutertee" }),
    );

    // Ohne Text: Keyword-Prüfung im Text entfällt
    let overview = (await withTenant(app, t, (tx) => seoOverview(tx)))!;
    let entry = overview.entries.find((e) => e.id === category.id)!;
    expect(entry.text).toBeNull();

    const saved = await withTenant(app, t, (tx) =>
      setCategoryTexts(tx, category.id, {
        intro: "  Bio Kräutertee\n aus eigenem Anbau.  ",
        description: "## Wie lange zieht Kräutertee?\r\n\r\nFünf bis acht **Minuten**.",
      }),
    );
    expect(saved?.intro).toBe("Bio Kräutertee aus eigenem Anbau.");
    expect(saved?.description).toBe("## Wie lange zieht Kräutertee?\n\nFünf bis acht **Minuten**.");

    overview = (await withTenant(app, t, (tx) => seoOverview(tx)))!;
    entry = overview.entries.find((e) => e.id === category.id)!;
    expect(entry.text).toContain("Bio Kräutertee aus eigenem Anbau.");
    expect(entry.text).not.toContain("**");
    expect(entry.autoDescription).toBe("Bio Kräutertee aus eigenem Anbau.");
    const findings = checkSeo(overview.entries, overview.shopName).filter(
      (f) => f.entry === `category:${category.id}`,
    );
    expect(findings.map((f) => f.check)).not.toContain("keywordNotInText");

    // Nur ein Feld ändern – das andere bleibt
    await withTenant(app, t, (tx) => setCategoryTexts(tx, category.id, { intro: "" }));
    const after = await withTenant(app, t, (tx) => getCategory(tx, category.id));
    expect(after?.intro).toBe("");
    expect(after?.description).toContain("Kräutertee");

    // Fremder Mandant: sieht nichts, ändert nichts
    expect(await withTenant(app, other, (tx) => getCategory(tx, category.id))).toBeNull();
    expect(
      await withTenant(app, other, (tx) => setCategoryTexts(tx, category.id, { intro: "x" })),
    ).toBeNull();
  });
});
