import { expect, test } from "@playwright/test";
import { ADMIN, OPERATOR, STATE, TESTFIRMA } from "./constants";
import { acceptNextDialog, blockForeignHosts, unique, waitForMail } from "./helpers";

/*
 * Abnahme Betreiber-Bereich: als Betreiber Mehr → „Betrieb (alle Firmen)“, Testfirma sperren,
 * prüfen, dass sie gesperrt ist (Admin der Firma, Shop, Mail an den Inhaber), entsperren,
 * Protokoll ansehen. Betreiber ist lokal OPERATOR.email (OPERATOR_EMAILS, playwright.config.ts).
 */

test.use({ storageState: STATE.operator });

test("Testfirma sperren, Sperre prüfen, entsperren, Protokoll", async ({ page, browser }, info) => {
  await blockForeignHosts(page.context());
  const reason = `E2E Abnahme ${unique(info)}`;

  // Mehr → Betrieb (alle Firmen)
  await page.goto("/mehr");
  await page.getByRole("link", { name: "Betrieb (alle Firmen)" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Betreiber-Übersicht" })).toBeVisible();
  await page.getByRole("textbox", { name: "Firmen suchen" }).fill(TESTFIRMA.slug);
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.getByRole("link", { name: TESTFIRMA.company, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: TESTFIRMA.company })).toBeVisible();

  // Sperren mit Grund
  // „Grund“ gibt es auch bei „Interne Firma“ – das Feld im Formular zum Sperren nehmen
  await page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Firma sperren" }) })
    .getByLabel("Grund")
    .fill(reason);
  await page.getByRole("button", { name: "Firma sperren" }).click();
  await expect(page).toHaveURL(/hinweis=gesperrt/);
  await expect(page.getByRole("main").getByText("gesperrt", { exact: true }).first()).toBeVisible();
  const blockedMail = await waitForMail(TESTFIRMA.email, /ist gesperrt$/);
  expect(blockedMail.text).toContain(`Grund: ${reason}`);

  // Die Firma sieht nur den Hinweis, ihr Shop ist nicht erreichbar
  const owner = await browser.newContext({
    ...info.project.use,
    baseURL: ADMIN,
    storageState: STATE.testfirma,
  });
  await blockForeignHosts(owner);
  const ownerPage = await owner.newPage();
  await ownerPage.goto("/");
  await expect(ownerPage).toHaveURL(`${ADMIN}/gesperrt`);
  await expect(ownerPage.getByRole("heading", { name: "Deine Firma ist gesperrt" })).toBeVisible();
  await expect(ownerPage.getByText(`Grund: ${reason}`)).toBeVisible();
  const shop = await ownerPage.request.get(`http://localhost:3101/s/${TESTFIRMA.slug}`);
  expect(shop.status()).toBe(503);

  // Entsperren
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Sperre aufheben" }).click();
  await expect(page).toHaveURL(/hinweis=entsperrt/);
  await expect(page.getByRole("button", { name: "Firma sperren" })).toBeVisible();
  await waitForMail(TESTFIRMA.email, /ist wieder frei$/);
  await ownerPage.goto("/");
  await expect(ownerPage).toHaveURL(`${ADMIN}/`);
  await expect(ownerPage.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await owner.close();

  // Protokoll: beide Schritte mit Betreiber und Grund
  await page.getByRole("link", { name: "Protokoll" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Protokoll" })).toBeVisible();
  const entries = page.getByRole("listitem");
  await expect(
    entries.filter({ hasText: `Firma gesperrt: ${TESTFIRMA.company}` }).filter({ hasText: reason }),
  ).toContainText(OPERATOR.email);
  await expect(
    entries.filter({ hasText: `Firma entsperrt: ${TESTFIRMA.company}` }).first(),
  ).toBeVisible();
});
