import { expect, test, type Page } from "@playwright/test";
import { SHOP } from "./constants";
import { blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme „Marke“ (Q3): Die Marke am Artikel steht im Shop in den strukturierten Daten; ohne
 * Eintrag fehlt sie. Eine Variante = Offer mit festem Preis.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

/** schema.org Product der Seite */
async function productData(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.map((b) => JSON.parse(b)).find((b) => b["@type"] === "Product");
}

test("Marke am Artikel", async ({ page }, info) => {
  const id = unique(info);
  const path = `${SHOP}/produkt/e2e-marke-${id.toLowerCase()}`;
  const brand = page.getByLabel("Marke", { exact: true });
  const save = page
    .locator("form")
    .filter({ has: brand })
    .getByRole("button", { name: "Speichern", exact: true });

  await page.goto("/artikel/neu");
  await page.getByLabel("Titel", { exact: true }).fill(`E2E Marke ${id}`);
  await page.getByLabel("SKU", { exact: true }).fill(`E2E-MARKE-${id}`);
  await page.getByLabel("Preis brutto €", { exact: true }).fill("9,90");
  await save.click();
  await expect(page).toHaveURL(/neu=1/);
  const editor = page.url();

  await page.goto(path);
  const plain = await productData(page);
  expect(plain.brand).toBeUndefined();
  expect(plain.offers).toMatchObject({ "@type": "Offer", price: "9.90", priceCurrency: "EUR" });

  await page.goto(editor);
  await brand.fill("Filzwerk");
  await save.click();
  await expect(page).toHaveURL(/gespeichert=1/);
  await expect(brand).toHaveValue("Filzwerk");

  await page.goto(path);
  expect((await productData(page)).brand).toEqual({ "@type": "Brand", name: "Filzwerk" });
});
