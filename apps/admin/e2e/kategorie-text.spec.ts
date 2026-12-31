import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Sprint Q11: Beschreibungstext für Kategorien. In der Kategorienliste „Text schreiben“, auf der
 * eigenen Seite Einleitung und Text speichern; im Shop steht die Einleitung unter der Überschrift,
 * der Text mit Zwischenüberschrift unter den Artikeln, die Einleitung als Meta-Beschreibung.
 * Danach alles wie vorher.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Kategorietext: Einleitung oben, Text unter den Artikeln", async ({ page }) => {
  const [category] = await withOwner(
    (sql) => sql<{ id: string; name: string; slug: string; seo: string }[]>`
      select c.id, c.name, c.slug, c.seo_description as seo from categories c
      join shops s on s.tenant_id = c.tenant_id and s.slug = 'demo'
      where not c.members_only
        and exists (select 1 from products p where p.category_id = c.id and p.active and not p.members_only)
      order by c.position, c.name limit 1`,
  );
  const reset = () =>
    withOwner(
      (sql) =>
        sql`update categories set intro = '', description = '', seo_description = ${category!.seo}
          where id = ${category!.id}`,
    );
  await withOwner(
    (sql) => sql`update categories set intro = '', description = '', seo_description = ''
      where id = ${category!.id}`,
  );
  try {
    await page.goto("/artikel/kategorien");
    await page
      .getByRole("listitem")
      .filter({ has: page.getByRole("textbox", { name: `Name von ${category!.name}` }) })
      .getByRole("link", { name: "Text schreiben" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/artikel/kategorien/${category!.id}$`));
    const form = page.locator("[data-kategorie-form]");
    // Zu lang geht nicht: der Server prüft auch ohne maxlength im Browser
    await form
      .getByLabel("Text (unter den Artikeln)")
      .evaluate((el) => el.removeAttribute("maxlength"));
    await form.getByLabel("Text (unter den Artikeln)").fill("x".repeat(20_001));
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form.getByText(/Text höchstens 20\.000 Zeichen/)).toBeVisible();

    await form.getByLabel("Einleitung (oben)").fill("Ausgewählte Sorten aus der E2E-Testküche.");
    await form
      .getByLabel("Text (unter den Artikeln)")
      .fill(
        "# Wie lagere ich das richtig?\n\nKühl und **trocken** – mehr in den [häufigen Fragen](/faq).",
      );
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form.getByText("Gespeichert.")).toBeVisible();

    await page.goto(`${SHOP}/kategorie/${category!.slug}`);
    await expect(page.locator("[data-kategorie-einleitung]")).toHaveText(
      "Ausgewählte Sorten aus der E2E-Testküche.",
    );
    const text = page.locator("[data-kategorie-text]");
    await expect(
      text.getByRole("heading", { level: 2, name: "Wie lagere ich das richtig?" }),
    ).toBeVisible();
    await expect(text.locator("strong")).toHaveText("trocken");
    await expect(text.getByRole("link", { name: "häufigen Fragen" })).toHaveAttribute(
      "href",
      /\/s\/demo\/faq$/,
    );
    // Text steht unter den Artikeln
    const grid = await page.locator("main a[href*='/produkt/']").first().boundingBox();
    const box = await text.boundingBox();
    expect(box!.y).toBeGreaterThan(grid!.y);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "Ausgewählte Sorten aus der E2E-Testküche.",
    );
  } finally {
    await reset();
  }
});
