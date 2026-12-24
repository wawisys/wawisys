import { expect, test } from "@playwright/test";
import { E2E_PRODUCT, SHOP } from "./constants";
import { blockForeignHosts, buyer, checkout, linkFrom, unique, waitForMail } from "./helpers";

/*
 * Abnahme C12 – B2B-Preise: Kundengruppe mit 10 % und Nettoanzeige anlegen, für den Testartikel
 * einen festen Nettopreis setzen, einen Kunden zuordnen. Ohne Anmeldung zeigt der Shop den
 * normalen Preis, nach der Anmeldung unter „Mein Konto“ den Gruppenpreis netto – auch in der
 * Kasse und in der Bestellung.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Kundengruppe: fester Nettopreis gilt angemeldet im Shop", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const group = `E2E Händler ${suffix}`;

  // Gruppe anlegen
  await page.goto("/kunden");
  await page.getByRole("link", { name: "Kundengruppen" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Kundengruppen" })).toBeVisible();
  await page.getByLabel("Name").fill(group);
  await page.getByLabel("Rabatt in %").fill("10");
  await page.getByRole("checkbox", { name: /Preise netto zeigen/ }).check();
  await page.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: group })).toBeVisible();
  await expect(page.getByText(/^Gruppe angelegt\./)).toBeVisible();

  // Fester Preis netto: 10,00 € + 19 % = 11,90 € brutto statt 20,00 €
  await page.getByLabel("Artikelnummer").fill(E2E_PRODUCT.sku);
  await page.getByLabel("Preis netto in €").fill("10,00");
  await page.getByRole("button", { name: "Preis setzen" }).click();
  await expect(page.getByText(`Preis für ${E2E_PRODUCT.sku} gespeichert.`)).toBeVisible();
  await expect(page.getByText(/10,00\s€\s*statt 16,81\s€/)).toBeVisible();

  // Kunde anlegen und der Gruppe zuordnen
  await page.goto("/kunden/neu");
  await page.getByLabel("Vorname").fill("Bernd");
  await page.getByLabel("Nachname").fill(`Großhandel ${suffix}`);
  await page.locator("#company").fill("Café Bernd");
  await page.getByLabel("E-Mail", { exact: true }).fill(who.email);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Kunde angelegt.")).toBeVisible();
  await page.getByLabel("Kundengruppe").selectOption({ label: group });
  await page.getByRole("button", { name: "Gruppe speichern" }).click();
  await expect(page.getByText(/^Gespeichert – angemeldet im Shop/)).toBeVisible();

  // Ohne Anmeldung: normaler Preis
  await page.goto(`${SHOP}/produkt/${E2E_PRODUCT.slug}`);
  await expect(page.getByText(`Dein Preis für „${group}“`)).toHaveCount(0);

  // Konto per Link anlegen, Passwort festlegen
  await page.goto(`${SHOP}/konto`);
  const linkSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Neu hier oder Passwort vergessen?" }),
  });
  await linkSection.getByLabel("E-Mail-Adresse").fill(who.email);
  await linkSection.getByRole("button", { name: "Link per Mail schicken" }).click();
  await expect(linkSection.getByRole("status")).toContainText(who.email);
  const mail = await waitForMail(who.email, /Kundenkonto/);
  await page.goto(linkFrom(mail, /\/konto\/link\/[\w-]+/));
  await page.getByRole("button", { name: "Jetzt anmelden" }).click();
  const password = `b2b-${suffix}-passwort`;
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen").fill(password);
  await page.getByRole("button", { name: "Passwort festlegen" }).click();
  await expect(page.getByText(/^Dein Passwort ist gespeichert\./)).toBeVisible();

  // Angemeldet: Gruppenpreis netto auf der Produktseite
  await page.goto(`${SHOP}/produkt/${E2E_PRODUCT.slug}`);
  await expect(page.getByText(`Dein Preis für „${group}“`)).toBeVisible();
  await expect(page.getByText("netto zzgl. MwSt.", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Einmalkauf 10,00\s€ netto$/ })).toBeChecked();
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  const cart = page.getByRole("dialog", { name: "Warenkorb" });
  await expect(cart.getByText("Warenwert netto")).toBeVisible();

  // Kasse: netto zzgl. MwSt., Gesamt brutto 11,90 € plus Versand
  await page.goto(`${SHOP}/kasse`);
  await expect(page.getByText(`Preise für Kundengruppe „${group}“ · netto`)).toBeVisible();
  await expect(
    page.getByText("Positionen netto zzgl. MwSt.; Gesamtbetrag inkl. MwSt."),
  ).toBeVisible();
  await checkout(page, who);
  await expect(page.getByText(/11,90\s€/).first()).toBeVisible();
});
