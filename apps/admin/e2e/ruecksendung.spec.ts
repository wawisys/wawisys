import { expect, test } from "@playwright/test";
import { E2E_PRODUCT } from "./constants";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  pdfText,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme C8 – Rücksendung mit Gutschrift: im Shop 2 × Testartikel per Vorkasse bestellen,
 * bezahlt markieren, versenden, Rechnung abwarten. Ein Stück kommt zurück (zurück ins Lager),
 * gleich erstattet: Hinweis zum Zurücküberweisen, Gutschrift GS-… als PDF mit Bezug auf die
 * Rechnung, Mail mit Anhang an den Kunden. Danach lässt sich nur noch das zweite Stück erfassen.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Rücksendung nach dem Versand: Bestand, Erstattung und Gutschrift", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who);

  await openOrder(page, number);
  // Vor dem Versand keine Rücksendungen
  await expect(page.getByRole("heading", { name: "Rücksendungen" })).toHaveCount(0);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  const invoice = page.getByRole("link", { name: /^Rechnung .+ \(PDF\)$/ });
  await expect(async () => {
    await page.reload();
    await expect(invoice).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const invoiceNumber = /Rechnung (\S+) \(PDF\)/.exec((await invoice.innerText()) ?? "")![1]!;

  const section = page.locator("#ruecksendungen");
  await expect(section.getByRole("heading", { name: "Rücksendungen" })).toBeVisible();
  await expect(section.getByText("noch 2 Stück · bis 40,00 €")).toBeVisible();
  await section.getByLabel("Menge zurück").fill("1");
  await expect(section.getByRole("checkbox", { name: "Zurück ins Lager" })).toBeChecked();
  await section.getByLabel("Grund").selectOption({ label: "Widerruf" });
  await expect(
    section.getByRole("checkbox", { name: "Gleich erstatten und Gutschrift erstellen" }),
  ).toBeChecked();
  acceptNextDialog(page);
  await section.getByRole("button", { name: "Rücksendung erfassen" }).click();
  await expect(
    section.getByText(
      /^Rücksendung erfasst\. Bitte 20,00 € selbst an den Kunden überweisen\. Gutschrift (TEST-)?GS-\d{5} erstellt\.$/,
    ),
  ).toBeVisible();

  await page.reload();
  await expect(section.getByText(/Widerruf · 20,00\s€ · Selbst überweisen/)).toBeVisible();
  await expect(
    section.getByText(`1× ${E2E_PRODUCT.title} · 20,00 € · zurück ins Lager`),
  ).toBeVisible();
  const credit = section.getByRole("link", { name: /^Gutschrift (TEST-)?GS-\d{5} \(PDF\)$/ });
  const creditNumber = /Gutschrift (\S+) \(PDF\)/.exec(await credit.innerText())![1]!;
  const pdf = await page.request.get((await credit.getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-disposition"]).toContain(`Gutschrift-${creditNumber}.pdf`);
  const text = await pdfText(await pdf.body());
  expect(text).toMatch(/(Test)?[Gg]utschrift \(Rechnungskorrektur\)/);
  expect(text).toContain(`Zu Rechnung ${invoiceNumber}`);
  expect(text).toContain(E2E_PRODUCT.title);
  expect(text).toContain("Der Betrag wird auf dein Konto überwiesen.");

  const mail = await waitForMail(
    who.email,
    new RegExp(`^(\\[Test\\] )?Erstattung zu Bestellung ${number}$`),
  );
  expect(mail.text).toContain("Wir erstatten dir 20,00");
  expect(mail.text).toContain(`Die Gutschrift ${creditNumber} findest du im Anhang.`);

  // Nur noch das zweite Stück; es kommt beschädigt zurück
  await expect(section.getByText("noch 1 Stück · bis 20,00 €")).toBeVisible();
  await section.getByLabel("Menge zurück").fill("1");
  await section.getByRole("checkbox", { name: "Zurück ins Lager" }).uncheck();
  await section.getByLabel("Grund").selectOption({ label: "Defekt oder beschädigt" });
  acceptNextDialog(page);
  await section.getByRole("button", { name: "Rücksendung erfassen" }).click();
  // Danach ist nichts mehr offen: das Formular weicht dem Hinweis, die Liste zeigt das Ergebnis
  await expect(section.getByText("Alle Positionen sind zurückgekommen.")).toBeVisible();
  await expect(
    section.getByRole("link", { name: /^Gutschrift (TEST-)?GS-\d{5} \(PDF\)$/ }),
  ).toHaveCount(2);
  await expect(
    section.getByText(`1× ${E2E_PRODUCT.title} · 20,00 € · nicht verkaufbar`),
  ).toBeVisible();
});
