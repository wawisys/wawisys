import { expect, test } from "@playwright/test";
import { addDays, berlinParts, berlinToday } from "@wawisys/db";
import { E2E_PROMOTION_PRODUCT as GLOVE, E2E_SALE_PRODUCT as SHEARS, SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Sprint M20 – Rabattaktion auf mehrere Artikel: zwei Artikel in der Liste ankreuzen →
 * „Befristeter Rabatt“ → 20 % ab jetzt. Die Startseite zeigt ein Banner, die Aktionsseite genau
 * diese zwei Artikel zum Rabattpreis. „Aktion jetzt beenden“ → Hinweis auf der Aktionsseite und
 * normale Preise. Dazu: Marke im Formular (ohne anzulegen). Aufgeräumt wird wie bei M19.
 */

const NAME = "E2E Gartenwoche";
const BRAND = "E2E Gartenmarke";

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Rabattaktion: Artikel ankreuzen, im Shop sehen, beenden", async ({ page }) => {
  const until = addDays(berlinToday(), 3);
  await withOwner(
    (sql) =>
      sql`update products set brand = ${BRAND} where slug in (${SHEARS.slug}, ${GLOVE.slug})`,
  );
  try {
    await page.goto("/artikel?q=E2E+Garten");
    for (const { title } of [SHEARS, GLOVE])
      await page
        .getByRole("checkbox", { name: `${title} auswählen` })
        .filter({ visible: true })
        .check();
    await page.getByRole("button", { name: "Befristeter Rabatt" }).click();
    await expect(page).toHaveURL(
      /\/kunden\/rabattcodes\/aktionen\/neu\?auswahl=[0-9a-f-]{36},[0-9a-f-]{36}#aktion$/,
    );
    await expect(page.locator("[data-aktion-auswahl]")).toContainText("2 Artikel in der Aktion");

    const form = page.locator("[data-rabattaktion]");
    await form.getByLabel("Name der Aktion (freiwillig)").fill(NAME);
    await form.getByLabel("Rabatt in %").fill("20");
    await form.getByLabel("Live ab").fill(berlinToday());
    await form.getByLabel("Uhrzeit").selectOption(String(berlinParts(new Date()).hour));
    await form.getByLabel("Endet am").fill(until);
    await form.getByRole("button", { name: "Aktion anlegen" }).click();
    await expect(page).toHaveURL(/\/kunden\/rabattcodes\/aktionen\/[0-9a-f-]{36}\?neu=1$/);
    await expect(page.getByText(`Rabattaktion: ${NAME}`)).toBeVisible();

    // Startseite: ein Banner für die Aktion, es führt zur Aktionsseite
    await page.goto(SHOP);
    const banner = page.locator("[data-angebotsbanner]").filter({ hasText: `20 % auf ${NAME}` });
    await expect(banner).toHaveCount(1);
    await expect(banner).toContainText("2 Artikel");
    await expect(banner).not.toContainText("statt");
    await banner.getByRole("link").click();
    await expect(page).toHaveURL(/\/aktion\/e2e-gartenwoche$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`20 % auf ${NAME}`);
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expect(page.locator("[data-rabatt-badge]")).toHaveCount(2);
    await expect(page.getByText(/16,00\s€/).first()).toBeVisible();
    await expect(page.getByText(/8,00\s€/).first()).toBeVisible();

    // Beenden gilt für alle Artikel
    await page.goto("/kunden/rabattcodes/aktionen");
    await page.locator("[data-lauf]").filter({ hasText: NAME }).getByRole("link").first().click();
    await expect(page.getByRole("heading", { name: /^Rabattaktion · Lauf/ })).toBeVisible();
    await page.getByRole("button", { name: "Aktion jetzt beenden" }).click();
    await expect(page.getByText(/^Ergebnis:/)).toBeVisible();
    await page.goto(`${SHOP}/aktion/e2e-gartenwoche`);
    await expect(page.locator("[data-aktion-beendet]")).toBeVisible();
    await page.goto(`${SHOP}/produkt/${GLOVE.slug}`);
    await expect(page.getByText(/^10,00\s€/).first()).toBeVisible();
    await expect(page.locator("[data-rabatt]")).toHaveCount(0);

    // Ohne Auswahl: Kategorie oder Marke, mit Zahl der Artikel
    await page.goto("/kunden/rabattcodes/aktionen/neu#aktion");
    await form.getByLabel("Kategorie oder Marke").selectOption({ label: `${BRAND} (2 Artikel)` });
  } finally {
    await withOwner(async (sql) => {
      // Auch den Lauf: er sperrte sonst den „Testlauf jetzt“ in automat.spec.ts (ein Lauf je Woche)
      await sql`delete from automation_runs where promotion_id in
        (select id from sale_promotions where title = ${NAME})`;
      await sql`delete from product_sales where product_id in
        (select id from products where slug in (${SHEARS.slug}, ${GLOVE.slug}))`;
      await sql`delete from sale_promotions where title = ${NAME}`;
    });
  }
});
