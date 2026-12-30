import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Artikelliste mit Filtern (Sprint W7): eine Landingpage im Demo-Shop zeigt alle Artikel der Marke
 * „E2E“, gefiltert nach Modell und Kategorie. Artikel, Kategorien, Seite und Vorlage legt der Test
 * an und räumt sie wieder weg.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Artikelliste: Modell und Kategorie filtern, Zurücksetzen zeigt wieder alles", async ({
  page,
}) => {
  const run = `${Date.now()}`;
  const slug = `e2e-marke-${run}`;
  const pageId = randomUUID();
  const brand = `E2E${run}`;
  const products: string[] = [];
  const categories: string[] = [];
  const tenant = await withOwner(async (sql) => {
    const [shop] = await sql<{ tenant_id: string }[]>`
      select tenant_id from shops where slug = 'demo'`;
    for (const part of ["Akku", "Messer"]) {
      const [cat] = await sql<{ id: string }[]>`
        insert into categories (tenant_id, name, slug)
        values (${shop!.tenant_id}, ${`E2E${run}-${part}`}, ${`e2e-${run}-${part.toLowerCase()}`})
        returning id`;
      categories.push(cat!.id);
      for (const model of ["310", "450X"]) {
        const [p] = await sql<{ id: string }[]>`
          insert into products (tenant_id, category_id, title, slug, active, options, fits_models)
          values (${shop!.tenant_id}, ${cat!.id}, ${`${part} für ${model}`},
            ${`e2e-${run}-${part}-${model}`.toLowerCase()}, true,
            ${JSON.stringify([{ name: "Marke", values: [brand] }])}::jsonb,
            ${[`${brand} Robo ${model}`, "967 62"]})
          returning id`;
        products.push(p!.id);
        await sql`insert into variants (tenant_id, product_id, sku, price_gross, tax_rate, option_values)
          values (${shop!.tenant_id}, ${p!.id}, ${`E2E-${run}-${part}-${model}`}, 1990, 19,
            ${JSON.stringify({ Marke: brand })}::jsonb)`;
      }
    }
    await sql`insert into content_pages (id, tenant_id, kind, slug, title, status, published_at)
      values (${pageId}, ${shop!.tenant_id}, 'page', ${slug}, 'E2E Marke', 'published', now())`;
    const sections = [
      {
        id: "liste",
        type: "product-list",
        visible: true,
        settings: { title: "Alle Teile", optionValue: brand, categoriesLabel: "Bauteil" },
        blocks: [],
      },
    ];
    await sql`update shops set theme_settings = jsonb_set(
        coalesce(theme_settings, '{}'::jsonb) || jsonb_build_object('templates',
          coalesce(theme_settings->'templates', '{}'::jsonb)),
        '{templates,pages}',
        coalesce(theme_settings->'templates'->'pages', '{}'::jsonb)
          || jsonb_build_object(${pageId}::text, ${JSON.stringify(sections)}::jsonb))
      where slug = 'demo'`;
    return shop!.tenant_id;
  });
  try {
    await page.goto(`${SHOP}/${slug}`);
    const list = page.locator('[data-wws="artikelliste"]');
    const tiles = list.locator('[data-wws="produktkachel-titel"]');
    await expect(tiles).toHaveCount(4);
    const model = list.getByLabel("Modell");
    // Ohne Marke; die Typnummer ist kein Modell
    await expect(model.locator("option")).toHaveText(["Alle", "Robo 310 (2)", "Robo 450X (2)"]);

    await model.selectOption({ label: "Robo 310 (2)" });
    await expect(tiles).toHaveCount(2);
    await list.getByLabel("Bauteil").selectOption({ index: 2 });
    await expect(tiles).toHaveText(["Messer für 310"]);
    await expect(page).toHaveURL(/modell=.*teil=/);

    // Die Adresse allein genügt, z. B. als Lesezeichen
    await page.reload();
    await expect(tiles).toHaveCount(1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await list.getByRole("link", { name: "Filter zurücksetzen" }).click();
    await expect(tiles).toHaveCount(4);
  } finally {
    await withOwner(async (sql) => {
      await sql`update shops set theme_settings = theme_settings #- array['templates', 'pages', ${pageId}::text]
        where slug = 'demo'`;
      await sql`delete from content_pages where id = ${pageId}`;
      await sql`delete from products where tenant_id = ${tenant} and id = any(${products})`;
      await sql`delete from categories where tenant_id = ${tenant} and id = any(${categories})`;
    });
  }
});
