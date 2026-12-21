import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  openSection,
  pdfText,
  unique,
} from "./helpers";

/*
 * Abnahme P2 – Rabattcodes: Kunden → Rabattcodes, Code anlegen (mit „Bei Abos“), im Demo-Shop
 * per Warenkorb und per ?rabatt=CODE einlösen, Betrag auf Bestellung und Rechnung prüfen.
 * Testartikel 20,00 €, Versand Deutschland 4,90 € → mit 10 % Rabatt 22,90 €.
 */

const MINUS_2 = /[-−]\s?2,00\s€/;

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

async function createCode(page: import("@playwright/test").Page, code: string) {
  await openSection(page, "Rabattcodes");
  await page.getByRole("link", { name: "Neuer Code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Neuer Rabattcode" })).toBeVisible();
  await page.getByLabel("Code").fill(code);
  await page.getByLabel("Art").selectOption({ label: "Prozent" });
  await page.getByLabel("Rabatt in %").fill("10");
  await page.getByLabel("Bei Abos").selectOption("limited");
  await page.getByLabel("Anzahl Lieferungen").fill("3");
  await page.getByRole("button", { name: "Rabattcode anlegen" }).click();
  await expect(page).toHaveURL(/\/kunden\/rabattcodes$/);
  const row = page.getByRole("listitem").filter({ hasText: code });
  await expect(row).toContainText("Aktiv");
  await expect(row).toContainText("10 %");
  await expect(row).toContainText("Abo: 3 Lieferungen");
  return row;
}

test("Code anlegen, im Warenkorb einlösen, Rabatt auf Bestellung und Rechnung", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const code = `E2E10${suffix}`;
  const row = await createCode(page, code);
  await expect(row).toContainText("0× eingelöst");

  // Shop: Code im Warenkorb eintippen
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: "Rabattcode eingeben" }).click();
  await cart.getByRole("textbox", { name: "Rabattcode" }).fill(code.toLowerCase());
  await cart.getByRole("button", { name: "Einlösen" }).click();
  await expect(cart.getByText(`Rabatt (${code})`)).toBeVisible();
  await expect(cart.getByRole("definition").filter({ hasText: MINUS_2 })).toBeVisible();
  await expect(cart.getByRole("definition").last()).toHaveText("22,90 €");
  await cart.getByRole("link", { name: "Zur Kasse" }).click();

  const summary = page.getByRole("region", { name: "Deine Bestellung" });
  await expect(summary.getByText(`Rabatt (${code})`)).toBeVisible();
  const number = await checkout(page, buyer(suffix));
  await expect(page.getByRole("heading", { name: "Danke für deine Bestellung!" })).toBeVisible();

  // Verwaltung: Rabatt in der Bestellung
  await openOrder(page, number);
  const totals = page.locator("tfoot");
  await expect(totals.getByRole("row", { name: `Rabattcode ${code}` })).toContainText(MINUS_2);
  await expect(totals.getByRole("row", { name: /^Gesamt/ })).toContainText("22,90 €");

  // Bezahlt und versendet → Rechnung entsteht; Rabatt steht auch dort
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  // Die Rechnung schreibt ein Hintergrund-Job (alle 2 s) – Seite neu laden, bis sie da ist
  const invoice = page.getByRole("link", { name: /^Rechnung .+ \(PDF\)$/ });
  await expect(async () => {
    await page.reload();
    await expect(invoice).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  const pdf = await page.request.get((await invoice.getAttribute("href"))!);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const text = await pdfText(await pdf.body());
  expect(text).toContain(`Rabatt (Code ${code})`);
  expect(text).toMatch(MINUS_2);
  expect(text).toMatch(/Gesamtbetrag \(brutto\)\n22,90\s€/);

  // Liste zählt die Einlösung
  await openSection(page, "Rabattcodes");
  await expect(page.getByRole("listitem").filter({ hasText: code })).toContainText("1× eingelöst");
});

test("Rabattlink ?rabatt=CODE legt den Code in den Korb", async ({ page }, info) => {
  const suffix = unique(info);
  const code = `E2ELINK${suffix}`;
  await createCode(page, code);

  await page.goto(`${SHOP}/?rabatt=${code}`);
  // Ohne den Parameter zurück auf die Startseite
  await expect(page).toHaveURL(new RegExp(`^${SHOP}/?$`));
  const cart = await addTestProductToCart(page);
  await expect(cart.getByText(`Rabatt (${code})`)).toBeVisible();
  await expect(cart.getByRole("definition").last()).toHaveText("22,90 €");
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, buyer(suffix));

  // Statusseite und Verwaltung zeigen den Betrag mit Rabatt
  await expect(page.getByText(`Rabatt (${code})`).or(page.getByText(code))).toBeVisible();
  await openOrder(page, number);
  await expect(
    page.locator("tfoot").getByRole("row", { name: `Rabattcode ${code}` }),
  ).toContainText(MINUS_2);
  await expect(page.locator("tfoot").getByRole("row", { name: /^Gesamt/ })).toContainText(
    "22,90 €",
  );
});
