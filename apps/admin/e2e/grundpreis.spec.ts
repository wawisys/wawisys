import { expect, test } from "@playwright/test";
import { E2E_UNIT_PRICE_PRODUCT as PRODUCT, SHOP } from "./constants";
import { addTestProductToCart, blockForeignHosts } from "./helpers";

/*
 * Abnahme KI Automat Sprint 1 – Grundpreis: am Artikel „Inhalt 200 g“ eintragen. Das Formular
 * rechnet den Grundpreis vor, Produktseite, Kachel und Warenkorb zeigen 14,95 € je kg.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Grundpreis aus dem Inhalt der Variante", async ({ page }) => {
  await page.goto(`/artikel?q=${PRODUCT.sku}`);
  await page.getByRole("link", { name: PRODUCT.title }).first().click();

  // Gültiger Inhalt zeigt den Grundpreis schon beim Tippen, ungültiger wird abgelehnt
  const content = page.getByLabel("Inhalt", { exact: true });
  const save = page
    .locator("form")
    .filter({ has: content })
    .getByRole("button", { name: "Speichern", exact: true });
  await content.fill("200 g");
  await expect(page.getByText(/Grundpreis 14,95\s€ \/ 1 kg/)).toBeVisible();
  await content.fill("zwei Pakete");
  await save.click();
  await expect(page.getByText("Inhalt wie 250 g, 0,75 l, 1 kg oder 2 m eingeben.")).toBeVisible();
  await content.fill("200 g");
  await save.click();
  await expect(page).toHaveURL(/gespeichert=1/);
  await expect(page.getByLabel("Inhalt", { exact: true })).toHaveValue("200 g");

  // Shop: Produktseite, Kachel unter „Alle Artikel“ und Warenkorb
  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
  await expect(page.getByText(/200 g · 14,95\s€ \/ 1 kg/)).toBeVisible();
  await page.goto(`${SHOP}/alle`);
  await expect(
    page.getByRole("link", { name: new RegExp(PRODUCT.title) }).getByText(/14,95\s€ \/ 1 kg/),
  ).toBeVisible();
  const cart = await addTestProductToCart(page, PRODUCT.slug);
  await expect(cart.getByText(/14,95\s€ \/ 1 kg/)).toBeVisible();
});
