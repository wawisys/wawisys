import { expect, test, type Page } from "@playwright/test";
import { E2E_PRODUCT, SHOP } from "./constants";
import {
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme EU-Mitteilung zur gesetzlichen Gewährleistung (Verordnung (EU) 2025/1960): Der erste
 * Klick auf den Satz am Artikel und in der Kasse zeigt sie vollständig, die Fußzeile führt auf
 * eine eigene Seite, die Bestellbestätigung hat sie als PDF im Anhang.
 */

const LABEL = "Deine gesetzlichen Gewährleistungsrechte";

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

/** Mitteilung ist geladen, in voller Breite sichtbar und nicht verzerrt */
async function expectNotice(page: Page, scope = page.locator("body")) {
  const image = scope.getByRole("img", {
    name: /Mindestens zwei Jahre gesetzliche Gewährleistung/,
  });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0))
    .toBe(true);
  const box = (await image.boundingBox())!;
  expect(box.height / box.width).toBeCloseTo(841.89 / 595.28, 1);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(scope.getByRole("link", { name: "europa.eu/youreurope/garantien" })).toBeVisible();
}

test("Gewährleistungslabel am Artikel, in der Kasse, in der Fußzeile und in der Mail", async ({
  page,
}, info) => {
  const trigger = page.getByRole("main").getByRole("link", { name: LABEL });
  const dialog = page.getByRole("dialog", { name: LABEL });

  await page.goto(`${SHOP}/produkt/${E2E_PRODUCT.slug}`);
  await trigger.click();
  await expectNotice(page, dialog);
  if (info.project.name === "mobil") {
    await dialog.getByRole("button", { name: "Vergrößern" }).click();
    await expect.poll(async () => (await dialog.getByRole("img").boundingBox())!.width).toBe(704);
  }
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("contentinfo").getByRole("link", { name: LABEL }).click();
  await expect(page).toHaveURL(`${SHOP}/gewaehrleistung`);
  await expect(page.getByRole("heading", { level: 1, name: LABEL })).toBeVisible();
  await expectNotice(page, page.getByRole("main"));

  await addTestProductToCart(page);
  await page.goto(`${SHOP}/kasse`);
  await trigger.click();
  await expectNotice(page, dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const who = buyer(`label-${unique(info)}`);
  await checkout(page, who);
  const mail = await waitForMail(who.email, /Deine Bestellung/);
  expect(mail.text).toContain("https://europa.eu/youreurope/garantien");
  expect(mail.attachments).toContain("Gesetzliche-Gewaehrleistung.pdf");
});
