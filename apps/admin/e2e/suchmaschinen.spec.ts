import { expect, test, type Page } from "@playwright/test";
import { SHOP } from "./constants";
import { blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme „Suchmaschinen“: Marke, Google-Titel und -Beschreibung am Artikel stehen im Shop in Titel,
 * Meta-Beschreibung und strukturierten Daten; ohne Eintrag fehlt die Marke. Kategorien haben eigene
 * Google-Angaben.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

const metaDescription = (page: Page) => page.locator('meta[name="description"]');

/** schema.org Product der Seite */
async function productData(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.map((b) => JSON.parse(b)).find((b) => b["@type"] === "Product");
}

test("Google-Angaben und Marke am Artikel", async ({ page }, info) => {
  const id = unique(info);
  const title = `E2E Google-Artikel ${id}`;
  const path = `${SHOP}/produkt/e2e-google-artikel-${id.toLowerCase()}`;
  const brand = page.getByLabel("Marke", { exact: true });
  const save = page
    .locator("form")
    .filter({ has: brand })
    .getByRole("button", { name: "Speichern", exact: true });

  await page.goto("/artikel/neu");
  await page.getByLabel("Titel", { exact: true }).fill(title);
  await page.getByLabel("Beschreibung", { exact: true }).fill("Aus der Beschreibung.");
  await page.getByLabel("SKU", { exact: true }).fill(`E2E-SEO-${id}`);
  await page.getByLabel("Preis brutto €", { exact: true }).fill("9,90");
  await save.click();
  await expect(page).toHaveURL(/neu=1/);
  const editor = page.url();

  await page.goto(path);
  await expect(page).toHaveTitle(new RegExp(`^${title} · `));
  await expect(metaDescription(page)).toHaveAttribute("content", "Aus der Beschreibung.");
  const plain = await productData(page);
  expect(plain.brand).toBeUndefined();
  expect(plain.offers).toMatchObject({ "@type": "Offer", price: "9.90", priceCurrency: "EUR" });

  await page.goto(editor);
  await brand.fill("Filzwerk");
  await page.getByLabel("Google-Titel").fill(`Google ${id}`);
  await page.getByLabel("Google-Beschreibung").fill("Nur für Google.");
  await save.click();
  await expect(page).toHaveURL(/gespeichert=1/);
  await expect(brand).toHaveValue("Filzwerk");

  await page.goto(path);
  await expect(page).toHaveTitle(`Google ${id}`);
  await expect(metaDescription(page)).toHaveAttribute("content", "Nur für Google.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  expect((await productData(page)).brand).toEqual({ "@type": "Brand", name: "Filzwerk" });
});

test("Google-Angaben einer Kategorie", async ({ page }, info) => {
  const id = unique(info);
  const name = `E2E Kategorie ${id}`;
  const row = page.getByRole("listitem").filter({ has: page.getByLabel(`Name von ${name}`) });

  await page.goto("/artikel/kategorien");
  await page.getByLabel("Neue Kategorie").fill(name);
  await page.getByRole("button", { name: "Anlegen" }).click();
  await row.getByText("Google-Titel und -Beschreibung").click();
  await row.getByLabel("Google-Titel").fill(`Kategorie bei Google ${id}`);
  await row.getByLabel("Google-Beschreibung").fill("Beschreibung der Kategorie.");
  await row.getByRole("button", { name: "Speichern" }).click();
  await expect(row.getByText("Google-Titel und -Beschreibung ✓")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);

  await page.goto(`${SHOP}/kategorie/e2e-kategorie-${id.toLowerCase()}`);
  await expect(page).toHaveTitle(`Kategorie bei Google ${id}`);
  await expect(metaDescription(page)).toHaveAttribute("content", "Beschreibung der Kategorie.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);

  await page.goto("/artikel/kategorien");
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Löschen" }).click();
  await expect(row).toHaveCount(0);
});
