import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Rahmen des Shops (Q8): Top-Leiste mit Icon und Laufschrift und Fußzeile im Admin pflegen und im
 * Shop sehen; am Handy das Menü über den Knopf öffnen. Danach gilt wieder der Standard.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Top-Leiste und Fußzeile gestalten", async ({ page, isMobile }) => {
  test.skip(isMobile, "Gilt für den ganzen Shop – einmal reicht");
  const reset = () =>
    withOwner(
      (sql) =>
        sql`delete from shop_frames where tenant_id = (select tenant_id from shops where slug = 'demo')`,
    );
  await reset();
  try {
    await page.goto("/menue?ort=top-leiste");
    await page.getByLabel("Top-Leiste anzeigen").check();
    await page.getByRole("button", { name: "Top-Leiste speichern" }).click();
    await expect(page.getByText("mindestens einen Hinweis")).toBeVisible();
    await page.getByRole("button", { name: "Hinweis hinzufügen" }).click();
    await page.getByLabel("Icon", { exact: true }).selectOption({ label: "Lieferwagen" });
    await page.getByLabel("Text", { exact: true }).fill("Versand in 2 Tagen");
    await page.getByLabel("Link (optional)").fill("/alle");
    await page.getByLabel("Als Laufschrift").check();
    await page.getByRole("button", { name: "Top-Leiste speichern" }).click();
    await expect(page.getByText("Gespeichert – der Shop zeigt die Top-Leiste")).toBeVisible();

    await page.goto("/menue?ort=fusszeile-aufbau");
    await page.getByLabel("Text unter dem Namen").fill("E2E Text im Footer");
    await page.getByLabel("Instagram").fill("https://instagram.com/e2e");
    await page.getByLabel("Copyright-Zeile").fill("© {jahr} E2E GmbH");
    await page.getByRole("button", { name: "Fußzeile speichern" }).click();
    await expect(page.getByText("Gespeichert – der Shop zeigt die Fußzeile")).toBeVisible();

    await page.goto(SHOP);
    const bar = page.getByRole("region", { name: "Hinweise" }).first();
    // Vorgelesen und per Tastatur erreichbar ist jeder Hinweis nur einmal
    await expect(bar.getByRole("link", { name: "Versand in 2 Tagen" })).toHaveCount(1);
    await expect(bar.locator("svg").first()).toBeVisible();
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByText("E2E Text im Footer")).toBeVisible();
    await expect(footer.getByRole("link", { name: "Instagram" })).toBeVisible();
    await expect(footer.getByText(`© ${new Date().getFullYear()} E2E GmbH`)).toBeVisible();
    await expect(footer.getByRole("link", { name: "Impressum" })).toBeVisible();
    await expect(footer.getByRole("link", { name: "Vertrag widerrufen" })).toBeVisible();
  } finally {
    await reset();
  }
});

test("Handy: Menü über den Knopf öffnen und schließen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Nur auf schmalen Bildschirmen");
  await page.goto(SHOP);
  const open = page.getByRole("button", { name: "Menü öffnen" });
  await open.click();
  const menu = page.getByRole("dialog", { name: "Menü" });
  await expect(menu.getByRole("link", { name: "Mein Konto" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await open.click();
  await menu.getByRole("link", { name: "Alle Artikel", exact: true }).click();
  await expect(page).toHaveURL(/\/alle$/);
  await expect(menu).toHaveCount(0);
});
