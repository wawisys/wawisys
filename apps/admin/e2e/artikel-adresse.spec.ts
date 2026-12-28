import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { blockForeignHosts, unique } from "./helpers";

/*
 * Abnahme „Adresse im Shop“: Ein langer Titel ergibt eine ungekürzte Adresse. Eine selbst gewählte
 * Adresse gilt sofort, die alte leitet dauerhaft weiter; ungültige und vergebene meldet das Feld.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Artikeladresse wählen und umziehen", async ({ page }, info) => {
  const id = unique(info);
  const title = `E2E Messer passend für Gardena Sileno City 250 ${id}`;
  const first = `e2e-messer-passend-fuer-gardena-sileno-city-250-${id.toLowerCase()}`;
  const second = `e2e-klingen-${id.toLowerCase()}`;
  const address = page.getByLabel("Adresse im Shop (optional)");
  const save = page
    .locator("form")
    .filter({ has: address })
    .getByRole("button", { name: "Speichern", exact: true });

  await page.goto("/artikel/neu");
  await page.getByLabel("Titel", { exact: true }).fill(title);
  await expect(address).toHaveAttribute("placeholder", first);
  await page.getByLabel("SKU", { exact: true }).fill(`E2E-ADR-${id}`);
  await page.getByLabel("Preis brutto €", { exact: true }).fill("9,90");
  await save.click();
  await expect(page).toHaveURL(/neu=1/);
  await expect(address).toHaveValue(first);
  expect((await page.request.get(`${SHOP}/produkt/${first}`)).status()).toBe(200);

  await address.fill("Neue Klingen");
  await save.click();
  await expect(page.getByText("Nur a–z, 0–9 und einzelne Bindestriche")).toBeVisible();
  await address.fill("e2e-testartikel");
  await save.click();
  await expect(page.getByText("gehört schon zu einem anderen Artikel")).toBeVisible();

  await address.fill(second);
  await save.click();
  await expect(page).toHaveURL(/gespeichert=1/);
  await expect(address).toHaveValue(second);

  const moved = await page.request.get(`${SHOP}/produkt/${first}`, { maxRedirects: 0 });
  expect(moved.status()).toBe(308);
  expect(moved.headers().location).toContain(`/produkt/${second}`);
  await page.goto(`${SHOP}/produkt/${first}`);
  await expect(page).toHaveURL(new RegExp(`/produkt/${second}$`));
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});
