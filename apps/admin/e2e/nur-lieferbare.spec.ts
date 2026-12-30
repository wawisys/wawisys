import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E_PRODUCT, SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Artikel-Auswahl mit „Nur lieferbare Artikel“: eine Landingpage im Demo-Shop zeigt einen
 * lieferbaren und einen ausverkauften Artikel – mit Schalter nur noch den lieferbaren. Seite und
 * Vorlage legt der Test an und räumt sie wieder weg.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Artikel-Auswahl: ausverkaufte fallen mit „Nur lieferbare Artikel“ weg", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Gilt für den ganzen Shop – einmal reicht");
  const slug = `e2e-lieferbar-${Date.now()}`;
  const [row] = await withOwner(
    (sql) => sql<
      { tenant_id: string; in_stock: string; sold_out: string | null; title: string | null }[]
    >`
      select s.tenant_id,
        (select id from products where tenant_id = s.tenant_id and slug = ${E2E_PRODUCT.slug}) as in_stock,
        so.id as sold_out, so.title
      from shops s
      left join lateral (
        select p.id, p.title from products p
        where p.tenant_id = s.tenant_id and p.active and not p.members_only and not p.is_set
          and p.box is null and p.subscription_only = false
          and not exists (select 1 from variants v left join stock_levels l on l.variant_id = v.id
                          where v.product_id = p.id and coalesce(l.on_hand, 0) > 0)
          and exists (select 1 from variants v where v.product_id = p.id)
        order by p.created_at limit 1
      ) so on true
      where s.slug = 'demo'`,
  );
  test.skip(!row?.sold_out, "Kein ausverkaufter Artikel im Demo-Shop");
  const pageId = randomUUID();
  const section = (onlyInStock: boolean) => [
    {
      id: "auswahl",
      type: "product-grid",
      visible: true,
      settings: {
        title: "E2E Beliebte Teile",
        source: "auswahl",
        products: [row!.in_stock, row!.sold_out],
        showLink: false,
        onlyInStock,
      },
      blocks: [],
    },
  ];
  const setTemplate = (onlyInStock: boolean) =>
    withOwner(
      (sql) => sql`update shops set theme_settings = jsonb_set(
          coalesce(theme_settings, '{}'::jsonb) || jsonb_build_object('templates',
            coalesce(theme_settings->'templates', '{}'::jsonb)),
          '{templates,pages}',
          coalesce(theme_settings->'templates'->'pages', '{}'::jsonb)
            || jsonb_build_object(${pageId}::text, ${JSON.stringify(section(onlyInStock))}::jsonb))
        where slug = 'demo'`,
    );
  await withOwner(
    (sql) => sql`insert into content_pages (id, tenant_id, kind, slug, title, status, published_at)
      values (${pageId}, ${row!.tenant_id}, 'page', ${slug}, 'E2E Lieferbar', 'published', now())`,
  );
  try {
    const grid = page.locator('[data-wws="neuheiten"]');
    await setTemplate(false);
    await page.goto(`${SHOP}/${slug}`);
    await expect(grid.locator('[data-wws="produktkachel-titel"]')).toHaveCount(2);
    await expect(grid.getByText("ausverkauft")).toBeVisible();

    await setTemplate(true);
    await page.goto(`${SHOP}/${slug}`);
    await expect(grid.locator('[data-wws="produktkachel-titel"]')).toHaveCount(1);
    await expect(grid.getByText(E2E_PRODUCT.title)).toBeVisible();
    await expect(grid.getByText("ausverkauft")).toHaveCount(0);
  } finally {
    await withOwner(async (sql) => {
      await sql`update shops set theme_settings = theme_settings #- array['templates', 'pages', ${pageId}::text]
        where slug = 'demo'`;
      await sql`delete from content_pages where id = ${pageId}`;
    });
  }
});
