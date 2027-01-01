import { expect, test } from "@playwright/test";
import { E2E_TIER_PRODUCT as PRODUCT, SHOP } from "./constants";
import { addTestProductToCart, blockForeignHosts } from "./helpers";

/*
 * Abnahme C14 – Staffelpreise: am Artikel „ab 3 Stück 10 %“ für alle Kunden anlegen. Die
 * Produktseite zeigt die Stufe, der Warenkorb sagt, wie viel bis dahin fehlt, und rechnet ab
 * 3 Stück mit 9,00 € statt 10,00 €. C16: dazu ein fester Preis ab 5 Stück und der Hinweis auf der
 * Kachel.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Staffelpreis: ab 3 Stück 10 % im Shop und im Warenkorb", async ({ page }) => {
  // Admin: Stufe anlegen (beide Projekte setzen dieselbe Stufe, das ist gewollt gleich)
  await page.goto(`/artikel?q=${PRODUCT.sku}`);
  await page.getByRole("link", { name: PRODUCT.title }).first().click();
  await expect(page.getByRole("heading", { name: "Staffelpreise" })).toBeVisible();
  await page.getByLabel("Gilt für").selectOption({ label: "Alle Kunden" });
  await page.getByLabel("Ab Stück").fill("3");
  // „Rabatt in %“ gibt es seit Sprint M15 auch beim Restposten – das Feld der Staffel nehmen
  await page.locator("#tier-percent").fill("10");
  await page.getByRole("button", { name: "Stufe speichern" }).click();
  await expect(page.getByText("Ab 3 Stück 10 % gespeichert.")).toBeVisible();
  await expect(
    page.getByText(/ab 3 Stück 10 %\s*\(z\. B\. 9,00\s€ statt 10,00\s€\)/),
  ).toBeVisible();

  // C16: fester Preis für die Variante
  await page.getByLabel("Fester Preis je Variante").check();
  await page.getByLabel("Ab Stück").fill("5");
  await page.locator("#tier-price").fill("7,50");
  await page.getByRole("button", { name: "Stufe speichern" }).click();
  await expect(page.getByText(/Ab 5 Stück 7,50\s€ je Stück gespeichert\./)).toBeVisible();
  await expect(page.locator("[data-feste-staffeln]")).toContainText(/ab 5 Stück 7,50\s€ je Stück/);

  // Shop: Hinweis auf der Kachel
  await page.goto(`${SHOP}/suche?q=${encodeURIComponent(PRODUCT.title)}`);
  await expect(page.getByText("Staffelpreise ab 3 Stück").first()).toBeVisible();

  // Shop: Tabelle auf der Produktseite
  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
  await expect(page.getByText("Staffelpreise", { exact: true })).toBeVisible();
  await expect(page.getByText(/9,00\s€ je Stück/)).toBeVisible();
  await expect(page.getByText(/7,50\s€ je Stück/)).toBeVisible();

  // Warenkorb: erst Hinweis, ab 3 Stück der Staffelpreis
  const cart = await addTestProductToCart(page, PRODUCT.slug);
  await expect(cart.getByText("Noch 2 Stück, dann 10 % günstiger (ab 3 Stück)")).toBeVisible();
  const more = cart.getByRole("button", { name: `${PRODUCT.title}: eins mehr` });
  await more.click();
  await expect(cart.getByLabel("Menge")).toHaveText("2");
  await more.click();
  await expect(cart.getByLabel("Menge")).toHaveText("3");
  await expect(cart.getByText("Staffelpreis: 10 % günstiger")).toBeVisible();
  await expect(cart.getByText(/27,00\s€/).first()).toBeVisible();

  await expect(cart.getByText(/Noch 2 Stück, dann 7,50\s€ je Stück \(ab 5 Stück\)/)).toBeVisible();

  // Kasse: Staffelpreis steht bei der Position
  await page.goto(`${SHOP}/kasse`);
  await expect(page.getByText("Staffelpreis: 10 % günstiger")).toBeVisible();
  await expect(page.getByText(/27,00\s€/).first()).toBeVisible();
});
