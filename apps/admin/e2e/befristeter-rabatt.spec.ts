import { expect, test } from "@playwright/test";
import { addDays, berlinParts, berlinToday } from "@wawisys/db";
import { E2E_SALE_PRODUCT as PRODUCT, SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Sprint M19 – befristeter Rabatt für jeden Artikel: am Artikel „Befristeten Rabatt
 * anlegen“ → „Rabattaktionen“ mit vorgewähltem Artikel, 20 % ab jetzt bis in drei Tagen → der Shop
 * zeigt Rabattpreis, Badge, „Angebot bis …“ und den niedrigsten Preis der letzten 30 Tage, der
 * Warenkorb rechnet mit dem Rabattpreis. „Rabatt jetzt beenden“ → wieder der normale Preis.
 * Am Ende räumt der Test den Rabatt weg (er zählte sonst 30 Tage als Tiefstpreis).
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

const date = (day: string) => day.split("-").reverse().join(".");

test("Befristeter Rabatt: am Artikel anlegen, im Shop sehen, beenden", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Rabatt je Artikel – einmal reicht");
  const [row] = await withOwner(
    (sql) => sql<{ id: string }[]>`select id from products where slug = ${PRODUCT.slug}`,
  );
  const productId = row!.id;
  const until = addDays(berlinToday(), 3);
  try {
    await page.goto(`/artikel/${productId}`);
    const card = page.locator("[data-befristeter-rabatt]");
    await card.getByRole("link", { name: "Befristeten Rabatt anlegen" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/kunden/rabattcodes/aktionen/neu\\?artikel=${productId}#rabatt$`),
    );

    const form = page.locator('[data-eigenes-angebot="sale"]');
    await expect(form.getByLabel("Artikel")).toHaveValue(productId);
    await form.getByLabel("Rabatt in %").fill("20");
    await form.getByLabel("Live ab").fill(berlinToday());
    await form.getByLabel("Uhrzeit").selectOption(String(berlinParts(new Date()).hour));
    await form.getByLabel("Endet am").fill(until);
    await form.getByRole("button", { name: "Rabatt anlegen" }).click();
    await expect(page).toHaveURL(/\/kunden\/rabattcodes\/aktionen\/[0-9a-f-]{36}\?neu=1$/);
    await expect(page.getByText(`Befristeter Rabatt: ${PRODUCT.title}`)).toBeVisible();

    // Shop: Rabattpreis, normaler Preis durchgestrichen (= Tiefstpreis, der Artikel ist neu)
    await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
    const info = page.locator("[data-rabatt]");
    await expect(page.getByText(/^16,00\s€/).first()).toBeVisible();
    await expect(
      page
        .locator("s")
        .filter({ hasText: /20,00\s€/ })
        .first(),
    ).toBeVisible();
    await expect(page.getByText("−20 %").first()).toBeVisible();
    await expect(info.getByText(`Angebot bis ${date(until)}`)).toBeVisible();
    await expect(
      info.getByText(/^Angebot: 20 % günstiger als der niedrigste Preis der letzten 30 Tage/),
    ).toBeVisible();
    // Kachel in der Suche mit Badge
    await page.goto(`${SHOP}/suche?q=${encodeURIComponent(PRODUCT.title)}`);
    await expect(page.locator("[data-rabatt-badge]").first()).toHaveText("−20 %");

    // Admin: der Lauf ist live; Rabatt beenden → wieder der normale Preis
    await page.goto(`/artikel/${productId}`);
    await expect(card.getByText(`Läuft: −20 % bis ${date(until)}`)).toBeVisible();
    await page.goto("/kunden/rabattcodes/aktionen");
    await page
      .locator("[data-lauf]")
      .filter({ hasText: PRODUCT.title })
      .getByRole("link")
      .first()
      .click();
    await expect(page.getByRole("heading", { name: /^Befristeter Rabatt · Lauf/ })).toBeVisible();
    await page.getByRole("button", { name: "Rabatt jetzt beenden" }).click();
    // Lauf beendet: Ergebnis statt Knopf
    await expect(page.getByText(/^Ergebnis:/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Rabatt jetzt beenden" })).toHaveCount(0);
    await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
    await expect(page.getByText(/^20,00\s€/).first()).toBeVisible();
    await expect(page.locator("[data-rabatt]")).toHaveCount(0);
  } finally {
    await withOwner(async (sql) => {
      await sql`update automation_runs set status = 'stopped'
        where kind = 'sale' and status in ('approved', 'live')`;
      await sql`delete from product_sales where product_id = ${productId}`;
    });
  }
});
