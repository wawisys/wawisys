import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * SEO-Bereich (Q1): Übersicht mit Befunden, eigener Titel und eigene Beschreibung mit Vorschau –
 * der Shop zeigt den Titel. Handy und Rechner nehmen verschiedene Artikel; danach wieder leer.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("SEO: Übersicht, Titel und Beschreibung für einen Artikel", async ({ page, isMobile }) => {
  const [product] = await withOwner(
    (sql) => sql<{ id: string; slug: string; title: string }[]>`
      select p.id, p.slug, p.title from products p
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      where p.active and not p.members_only
      order by p.title offset ${isMobile ? 1 : 0} limit 1`,
  );
  const reset = () =>
    withOwner(
      (sql) =>
        sql`update products set seo_title = '', seo_description = '' where id = ${product!.id}`,
    );
  await reset();
  try {
    await page.goto("/seo");
    await expect(page.getByRole("heading", { name: "SEO", exact: true })).toBeVisible();
    await expect(page.getByText("Seiten geprüft")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Befunde" })).toBeVisible();

    await page.goto(`/seo/artikel/${product!.id}`);
    await expect(page.getByRole("heading", { name: product!.title })).toBeVisible();
    await expect(page.getByText("Vorschau in Google")).toBeVisible();
    const title = `${product!.title} online kaufen – E2E`;
    await page.getByLabel("SEO-Titel").fill(title);
    await page
      .getByLabel("Meta-Beschreibung")
      .fill(
        "Jetzt bestellen und schnell geliefert bekommen – mit allen Angaben zu Inhalt und Herkunft.",
      );
    // Vorschau und Längenanzeige folgen der Eingabe
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ Zeichen · ca\. \d+ von 580 px$/)).toBeVisible();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Gespeichert – der Shop zeigt es ab sofort.")).toBeVisible();

    await page.goto(`${SHOP}/produkt/${product!.slug}`);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /^Jetzt bestellen/,
    );
  } finally {
    await reset();
  }
});
