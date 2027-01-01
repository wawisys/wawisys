import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "./batch-rules.js";
import { berlinParts, STANDARD_SALE_TEXTS } from "./automation-rules.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { recordShopCheck, runsToCheck } from "./queries/automat-week.js";
import {
  advanceRuns,
  createManualRun,
  endSaleRun,
  getRun,
  listAutomationLog,
  pauseAutomation,
  type ManualTarget,
  type WriteTexts,
} from "./queries/automations.js";
import { activeCampaigns, campaignForRun } from "./queries/campaigns.js";
import { addToCart, createCart } from "./queries/cart.js";
import { saveProduct } from "./queries/catalog.js";
import { offerContentFor } from "./queries/offer-mail.js";
import { placeOrder } from "./queries/orders.js";
import { listBrands, promotionPage } from "./queries/promotions.js";
import { activeSales } from "./queries/sales.js";
import { bookStock } from "./queries/stock.js";
import {
  countStorefrontProducts,
  listStorefrontProducts,
  storefrontFacets,
} from "./queries/storefront.js";
import { createTenant } from "./queries/tenants.js";
import {
  categories,
  productImages,
  products,
  productSales,
  salePromotionProducts,
  salePromotions,
  shops,
  tenants,
  user,
  variants,
} from "./schema/index.js";

/* Rabattaktion (Sprint M20): befristeter Rabatt auf Kategorie, Marke oder Auswahl */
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
const now = new Date();
const { date, hour } = berlinParts(now);

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  for (const id of created) await owner.delete(tenants).where(eq(tenants.id, id));
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const standard: WriteTexts = async () => ({
  texts: STANDARD_SALE_TEXTS,
  source: "standard",
  note: null,
  ms: null,
});

/**
 * Firma mit Kategorie „Kekse“: Hafer (10,00 €, 5 Stück, Bild, Marke Korn), Nuss (20,00 €, 9 Stück,
 * Marke Korn), Leer (ohne Bestand), Alt (inaktiv), Club (nur für Mitglieder); dazu „Tee“ ohne
 * Kategorie (Marke Korn, 3 Stück)
 */
async function setup() {
  const userId = randomUUID();
  const label = `aktion-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const categoryId = await inTenant(async (tx) => {
    const [row] = await tx
      .insert(categories)
      .values({ tenantId: tenant, name: "Kekse", slug: "kekse" })
      .returning({ id: categories.id });
    return row!.id;
  });
  const add = (
    title: string,
    price: number,
    stock: number,
    extra: Partial<typeof products.$inferInsert> = {},
    image = false,
  ) =>
    inTenant(async (tx) => {
      const id = await saveProduct(tx, tenant, {
        title,
        description: "",
        categoryId,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${title}-${label}-${run}`,
            ean: null,
            priceGross: price,
            taxRate: 7,
          },
        ],
      });
      if (Object.keys(extra).length > 0)
        await tx.update(products).set(extra).where(eq(products.id, id));
      const [variant] = await tx
        .select({ id: variants.id })
        .from(variants)
        .where(eq(variants.productId, id));
      if (stock > 0)
        await bookStock(tx, tenant, { variantId: variant!.id, quantity: stock, reason: "receipt" });
      if (image)
        await tx.insert(productImages).values({
          tenantId: tenant,
          productId: id,
          basePath: `test/${run}-${title}`,
          widths: [320],
          width: 320,
          height: 320,
        });
      return { id, variantId: variant!.id };
    });
  const hafer = await add("Hafer", 1000, 5, { brand: "Korn" }, true);
  const nuss = await add("Nuss", 2000, 9, { brand: "Korn" });
  const leer = await add("Leer", 500, 0);
  const alt = await add("Alt", 500, 5, { active: false });
  const club = await add("Club", 500, 5, { membersOnly: true });
  const tee = await add("Tee", 800, 3, { brand: "Korn", categoryId: null });
  const create = (target: ManualTarget, percent = 20, days = 5) =>
    createManualRun(
      app,
      tenant,
      standard,
      { target, percent, liveDay: date, liveHour: hour, endsOn: addDays(date, days) },
      userId,
      now,
    );
  const advance = (at = now) => inTenant((tx) => advanceRuns(tx, tenant, at));
  const saleIds = async (at = now) =>
    [
      ...(
        await inTenant((tx) =>
          activeSales(
            tx,
            [hafer, nuss, leer, alt, club, tee].map((p) => p.id),
            at,
          ),
        )
      ).keys(),
    ].sort();
  return {
    tenant,
    inTenant,
    userId,
    categoryId,
    add,
    hafer,
    nuss,
    leer,
    alt,
    club,
    tee,
    create,
    advance,
    saleIds,
  };
}

const ids = (...list: { id: string }[]) => list.map((p) => p.id).sort();

describe("Rabattaktion (Sprint M20)", () => {
  it("Kategorie: feste Artikel, Ausgelassene mit Grund, ein Banner mit Link auf die Aktionsseite", async () => {
    const s = await setup();
    const manual = await s.create({
      kind: "promotion",
      scope: { by: "category", categoryId: s.categoryId },
    });
    expect(manual).toMatchObject({
      kind: "sale",
      status: "approved",
      // Hafer steht fürs Banner: als einziger mit Bild
      variantId: s.hafer.variantId,
      decision: {
        productTitle: "Kekse",
        articles: 2,
        skipped: "1 nur für Mitglieder, 1 ohne Bestand",
      },
    });
    expect(await s.inTenant((tx) => promotionPage(tx, "kekse"))).toBeNull();
    // Nach dem Anlegen dazugekommen: bleibt außen vor
    const neu = await s.add("Neu", 700, 4);

    await s.advance();
    const live = (await s.inTenant((tx) => getRun(tx, manual.id)))!;
    expect(live).toMatchObject({
      status: "live",
      decision: { offerPrice: 800, listPrice: 1000, articles: 2, quantity: 14 },
    });
    expect(await s.saleIds()).toEqual(ids(s.hafer, s.nuss));
    expect((await s.inTenant((tx) => activeSales(tx, [neu.id]))).size).toBe(0);

    const [view, ...more] = await s.inTenant((tx) => activeCampaigns(tx));
    expect(more).toHaveLength(0);
    expect(view!.content).toMatchObject({
      productTitle: "Kekse",
      percent: 20,
      promotion: { slug: "kekse", articles: 2 },
    });
    const mail = offerContentFor(view!);
    expect(mail).toMatchObject({
      subject: "20 % auf Kekse",
      ctaHref: "/aktion/kekse",
      ctaLabel: "Zur Aktion",
    });
    expect(mail.body).not.toContain("8,00");

    // Aktionsseite: genau diese Artikel, mit Rabattpreis
    const page = (await s.inTenant((tx) => promotionPage(tx, "kekse")))!;
    expect(page).toMatchObject({ title: "Kekse", percent: 20, active: true });
    const filter = { promotionId: page.id, sort: "name" as const };
    const cards = await s.inTenant((tx) => listStorefrontProducts(tx, filter));
    expect(cards.map((c) => [c.title, c.minPrice])).toEqual([
      ["Hafer", 800],
      ["Nuss", 1600],
    ]);
    expect(await s.inTenant((tx) => countStorefrontProducts(tx, filter))).toBe(2);
    const facets = await s.inTenant((tx) =>
      storefrontFacets(tx, undefined, false, undefined, page.id),
    );
    expect(facets.maxPrice).toBe(1600);

    // Prüfung der Shopseite: ein Artikel, dazu die Aktionsseite
    expect(await s.inTenant((tx) => runsToCheck(tx, now))).toMatchObject([
      { productTitle: "Hafer", offerPrice: 800, promotion: { slug: "kekse" } },
    ]);
  });

  it("Marke und Auswahl; ein Artikel steckt nie in zwei Angeboten", async () => {
    const s = await setup();
    expect(await s.inTenant((tx) => listBrands(tx))).toEqual([{ name: "Korn", products: 3 }]);
    await s.create({ kind: "sale", productId: s.nuss.id }, 10);
    const brand = await s.create({ kind: "promotion", scope: { by: "brand", brand: "Korn" } });
    expect(brand.decision).toMatchObject({ articles: 2, skipped: "1 schon im Angebot" });
    await expect(s.create({ kind: "sale", productId: s.tee.id })).rejects.toThrow(
      "schon ein offenes Angebot",
    );
    // Alle schon verplant oder nicht verkäuflich
    await expect(
      s.create({
        kind: "promotion",
        scope: { by: "selection", productIds: ids(s.hafer, s.leer, s.alt) },
      }),
    ).rejects.toThrow(
      "Kein Artikel für die Aktion übrig (1 nicht aktiv, 1 schon im Angebot, 1 ohne Bestand).",
    );
    await s.advance();
    expect(await s.saleIds()).toEqual(ids(s.hafer, s.nuss, s.tee));

    const other = await setup();
    const first = await other.create({
      kind: "promotion",
      scope: { by: "selection", productIds: [other.hafer.id] },
      title: "Winter & Tee",
    });
    const second = await other.create({
      kind: "promotion",
      scope: { by: "selection", productIds: [other.tee.id] },
      title: "Winter & Tee",
    });
    const slugs = await other.inTenant((tx) =>
      tx.select({ slug: salePromotions.slug }).from(salePromotions).orderBy(salePromotions.slug),
    );
    expect(slugs.map((r) => r.slug)).toEqual(["winter-tee", "winter-tee-2"]);
    expect(first.promotionId).not.toBe(second.promotionId);
    // Artikel einer anderen Firma lassen sich nicht hineinnehmen
    await expect(
      other.create({ kind: "promotion", scope: { by: "selection", productIds: [s.hafer.id] } }),
    ).rejects.toThrow("Kein Artikel für die Aktion übrig.");
  });

  it("Beim Start ausgefallene Artikel fehlen; ohne Artikel schlägt der Lauf fehl", async () => {
    const s = await setup();
    const manual = await s.create({
      kind: "promotion",
      scope: { by: "selection", productIds: ids(s.hafer, s.nuss) },
    });
    await s.inTenant((tx) =>
      tx.update(products).set({ active: false }).where(eq(products.id, s.hafer.id)),
    );
    await s.advance();
    expect(await s.inTenant((tx) => getRun(tx, manual.id))).toMatchObject({
      status: "live",
      variantId: s.nuss.variantId,
      decision: { articles: 1, offerPrice: 1600 },
    });
    const log = (await s.inTenant((tx) => listAutomationLog(tx))).map((l) => l.message);
    expect(log.some((m) => m.includes("Beim Start nicht dabei: 1 nicht aktiv"))).toBe(true);

    const tee = await s.create({
      kind: "promotion",
      scope: { by: "selection", productIds: [s.tee.id] },
    });
    await s.inTenant((tx) =>
      tx.update(products).set({ active: false }).where(eq(products.id, s.tee.id)),
    );
    await s.advance();
    expect(await s.inTenant((tx) => getRun(tx, tee.id))).toMatchObject({
      status: "failed",
      error: "Kein Artikel der Aktion ist noch verfügbar (1 nicht aktiv).",
    });
  });

  it("Fällt der Artikel fürs Banner aus, übernimmt ein anderer – auch nach dem Löschen", async () => {
    const s = await setup();
    const manual = await s.create({ kind: "promotion", scope: { by: "brand", brand: "Korn" } });
    await s.advance();
    await s.inTenant((tx) => tx.delete(products).where(eq(products.id, s.hafer.id)));
    await s.advance();
    expect(await s.inTenant((tx) => getRun(tx, manual.id))).toMatchObject({
      status: "live",
      variantId: s.nuss.variantId,
      decision: { offerPrice: 1600, listPrice: 2000 },
    });
    expect(await s.inTenant((tx) => campaignForRun(tx, manual.id))).toMatchObject({
      live: true,
      content: { promotion: { articles: 2 } },
    });
  });

  it("Beenden von Hand, „Alles anhalten“, gescheiterte Prüfung und Zeitablauf beenden alle Rabatte", async () => {
    const target = { kind: "promotion", scope: { by: "brand", brand: "Korn" } } as const;
    const byHand = await setup();
    const a = await byHand.create(target);
    await byHand.advance();
    await byHand.inTenant((tx) => endSaleRun(tx, byHand.tenant, a.id, byHand.userId));
    expect(await byHand.saleIds()).toEqual([]);
    expect(await byHand.inTenant((tx) => getRun(tx, a.id))).toMatchObject({
      status: "ended",
      // Rest über alle Artikel der Aktion: 5 + 9 + 3
      result: { sold: 0, rest: 17 },
    });
    expect(await byHand.inTenant((tx) => promotionPage(tx, "korn"))).toMatchObject({
      active: false,
    });

    const paused = await setup();
    await paused.create(target);
    await paused.advance();
    await paused.inTenant((tx) => pauseAutomation(tx, paused.tenant, paused.userId));
    expect(await paused.saleIds()).toEqual([]);

    const checked = await setup();
    const c = await checked.create(target);
    await checked.advance();
    const bad = [{ key: "page" as const, ok: false, message: "Aktionsseite antwortet mit 500." }];
    for (let i = 0; i < 3; i++)
      await checked.inTenant((tx) => recordShopCheck(tx, checked.tenant, c.id, bad));
    expect(await checked.saleIds()).toEqual([]);
    expect((await checked.inTenant((tx) => getRun(tx, c.id)))!.status).toBe("failed");

    const over = await setup();
    const d = await over.create(target, 20, 1);
    await over.advance();
    const later = new Date(now.getTime() + 3 * 86_400_000);
    expect(await over.saleIds(later)).toEqual([]);
    await over.advance(later);
    expect((await over.inTenant((tx) => getRun(tx, d.id)))!.status).toBe("ended");
  });

  it("Ergebnis zählt Verkäufe aller Aktionsartikel, nicht die der anderen", async () => {
    const s = await setup();
    const manual = await s.create({
      kind: "promotion",
      scope: { by: "selection", productIds: ids(s.hafer, s.nuss) },
    });
    await s.advance();
    const address = {
      name: "Kim Test",
      street: "Testweg 1",
      postalCode: "10115",
      city: "Berlin",
      country: "DE",
    };
    await s.inTenant(async (tx) => {
      const [shop] = await tx.select({ id: shops.id }).from(shops);
      const cartId = await createCart(tx, s.tenant, shop!.id);
      await addToCart(tx, s.tenant, cartId, s.hafer.variantId, 2);
      await addToCart(tx, s.tenant, cartId, s.nuss.variantId, 1);
      await addToCart(tx, s.tenant, cartId, s.tee.variantId, 1);
      await placeOrder(tx, {
        tenantId: s.tenant,
        shopId: shop!.id,
        cartId,
        email: `kunde-${run}@example.com`,
        phone: null,
        billingAddress: address,
        shippingAddress: address,
        paymentProvider: "prepayment",
        note: "",
        test: false,
        smallBusiness: false,
        allowSubscriptions: false,
      });
    });
    await s.inTenant((tx) => endSaleRun(tx, s.tenant, manual.id, s.userId));
    expect((await s.inTenant((tx) => getRun(tx, manual.id)))!.result).toMatchObject({
      sold: 3,
      revenue: 2 * 800 + 1600,
      rest: 3 + 8,
    });
  });

  it("RLS: andere Firmen sehen die Aktion nicht, die App kann sie nicht ändern", async () => {
    const s = await setup();
    const other = await setup();
    await s.create({ kind: "promotion", scope: { by: "brand", brand: "Korn" } });
    await s.advance();
    for (const table of [salePromotions, salePromotionProducts, productSales])
      expect(await other.inTenant((tx) => tx.select().from(table))).toHaveLength(0);
    expect(await other.inTenant((tx) => promotionPage(tx, "korn"))).toBeNull();
    await expect(
      s.inTenant((tx) => tx.update(salePromotions).set({ title: "Anders" })),
    ).rejects.toThrow();
    await expect(s.inTenant((tx) => tx.delete(salePromotionProducts))).rejects.toThrow();
  });

  it("startet auch 1.500 Artikel in wenigen Abfragen", async () => {
    const s = await setup();
    await owner.execute(sql`
      with p as (
        insert into products (tenant_id, title, slug, brand, active)
        select ${s.tenant}, 'Masse ' || n, 'masse-' || n, 'Masse', true from generate_series(1, 1500) n
        returning id, slug
      ), v as (
        insert into variants (tenant_id, product_id, sku, price_gross, tax_rate)
        select ${s.tenant}, p.id, p.slug || ${`-${run}`}, 1000, 19 from p returning id
      )
      select count(*) from v`);
    await owner.execute(sql`
      insert into stock_levels (tenant_id, variant_id, on_hand)
      select ${s.tenant}, v.id, 2 from variants v join products p on p.id = v.product_id
      where p.brand = 'Masse' and p.tenant_id = ${s.tenant}
      on conflict do nothing`);
    await s.create({ kind: "promotion", scope: { by: "brand", brand: "Masse" } });
    const started = Date.now();
    await s.advance();
    expect(Date.now() - started).toBeLessThan(10_000);
    const [count] = await s.inTenant((tx) =>
      tx.select({ n: sql<number>`count(*)::int` }).from(productSales),
    );
    expect(count!.n).toBe(1500);
  }, 30_000);
});
