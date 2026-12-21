import { expect, test, type Page } from "@playwright/test";
import { E2E_MEMBER_PRODUCT, E2E_PRODUCT, SHOP } from "./constants";
import {
  acceptNextDialog,
  blockForeignHosts,
  buyer,
  checkout,
  linkFrom,
  openOrder,
  openSection,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme S3–S9 – Kundenabos: Testartikel im Plan „Jeden Monat“ abonnieren (Vorkasse im
 * Rechnungsmodus, ohne Fremddienst), unter „Mein Abo“ überspringen, pausieren, kündigen mit
 * Kündigungsgrund und Rückhalteangebot; in der Verwaltung öffnet Abos → Auswertung.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

/** Eine Aktion im Kundenportal: Knopf → Blatt → Absenden → Hinweis */
async function portalAction(page: Page, button: string, fill: () => Promise<void>, submit: string) {
  await page.getByRole("button", { name: button }).click();
  const sheet = page.getByRole("dialog", { name: button });
  await expect(sheet).toBeVisible();
  await fill();
  await sheet.getByRole("button", { name: submit, exact: true }).click();
  await expect(sheet).toBeHidden();
  // Nur die Meldung der Seite – nicht die „Rendering …“-Anzeige von Next im Entwicklungsmodus
  return page.locator("main").getByRole("status");
}

/** „JJJJ-MM-TT“ in n Tagen (Berliner Zeit genügt für ein Datumsfeld) */
function inDays(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
}

test("Abo kaufen; unter „Mein Abo“ überspringen, pausieren, Rückhalteangebot, kündigen", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);

  // Shop: im Abo kaufen
  await page.goto(`${SHOP}/produkt/${E2E_PRODUCT.slug}`);
  await page.getByRole("radio", { name: /^Im Abo/ }).check();
  await page.getByRole("button", { name: "Jetzt abonnieren" }).click();
  await page.waitForURL(/\/kasse$/);
  const summary = page.getByRole("region", { name: "Deine Bestellung" });
  await expect(summary.getByRole("heading", { name: /^Dein Abo „/ })).toBeVisible();
  const number = await checkout(page, who, { submit: /^Zahlungspflichtig abonnieren$/ });
  await expect(page.getByRole("heading", { name: "Danke für deine Bestellung!" })).toBeVisible();

  // Vorkasse: Der Vertrag entsteht mit dem Zahlungseingang
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await expect(page.getByRole("button", { name: "Als versendet markieren" })).toBeVisible();

  // „Mein Abo“ unten im Shop: Anmeldelink per Mail
  await page.goto(`${SHOP}/`);
  await page.getByRole("contentinfo").getByRole("link", { name: "Mein Abo" }).click();
  await page.getByLabel("E-Mail-Adresse deines Abos").fill(who.email);
  await page.getByRole("button", { name: "Anmeldelink schicken" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  const mail = await waitForMail(who.email, /Anmeldelink/);
  await page.goto(linkFrom(mail, /\/abo\/anmelden\/[\w-]+/));
  await expect(page.getByRole("heading", { level: 1, name: "Meine Abos" })).toBeVisible();
  await page
    .getByRole("link", { name: /Verwalten/ })
    .first()
    .click();
  await expect(page.getByText(/^Abo \d+ · läuft/)).toBeVisible();

  // Nächste Lieferung überspringen
  const skipped = await portalAction(
    page,
    "Nächste Lieferung überspringen",
    async () => {},
    "Überspringen",
  );
  await expect(skipped).toBeVisible();

  // Pausieren bis in zwei Monaten (nach dem Überspringen liegt die nächste Lieferung gut einen Monat entfernt)
  const paused = await portalAction(
    page,
    "Pausieren",
    () => page.getByLabel("Pausieren bis").fill(inDays(60)),
    "Pausieren",
  );
  await expect(paused).toBeVisible();
  await expect(page.getByText(/^Abo \d+ · pausiert/)).toBeVisible();

  // Kündigen mit Grund „Zu teuer“ → Rückhalteangebot (15 % auf 3 Lieferungen) annehmen
  await page.getByRole("button", { name: "Abo kündigen" }).click();
  const cancel = page.getByRole("dialog", { name: "Abo kündigen" });
  await cancel.getByRole("radio", { name: "Zu teuer" }).check();
  await cancel.getByRole("button", { name: "Weiter" }).click();
  await expect(cancel).toContainText("15");
  await cancel.getByRole("button", { name: "Angebot annehmen" }).click();
  await expect(cancel).toBeHidden();
  await expect(page.locator("main").getByRole("status")).toBeVisible();
  await expect(page.getByText(/^Abo \d+ · (läuft|pausiert)/)).toBeVisible();

  // Doch kündigen: Grund ohne Angebot
  await page.getByRole("button", { name: "Abo kündigen" }).click();
  await cancel.getByRole("radio", { name: "Bin nicht zufrieden" }).check();
  await cancel.getByRole("button", { name: "Jetzt kündigen" }).click();
  await expect(cancel).toBeHidden();
  await expect(page.getByText(/^Abo \d+ · gekündigt/)).toBeVisible();

  // Verwaltung: Abos → Auswertung öffnet
  await openSection(page, "Abos");
  await page
    .getByRole("navigation", { name: "Werkzeuge" })
    .getByRole("link", { name: "Auswertung" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Abo-Auswertung" })).toBeVisible();
});

test("Mitglieds-Plan kaufen, Mitgliederartikel mit Rabatt", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(`club-${suffix}`);
  const memberPage = `${SHOP}/produkt/${E2E_MEMBER_PRODUCT.slug}`;

  // Ohne Mitgliedschaft: nur der Hinweis
  await page.goto(memberPage);
  await expect(page.getByText("Nur für Mitglieder")).toBeVisible();
  await expect(page.getByRole("button", { name: "In den Warenkorb" })).toBeHidden();

  // Club-Mitgliedschaft abonnieren und bezahlen
  await page.goto(`${SHOP}/produkt/club-mitgliedschaft`);
  const subscribe = page.getByRole("radio", { name: /^Im Abo/ });
  if (await subscribe.isVisible()) await subscribe.check();
  await page.getByRole("button", { name: "Jetzt abonnieren" }).click();
  await page.waitForURL(/\/kasse$/);
  const number = await checkout(page, who, { submit: /^Zahlungspflichtig abonnieren$/ });
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await expect(page.getByText("Bezahlt").first()).toBeVisible();

  // Als Mitglied anmelden (Link aus der Mail führt zurück zum Artikel)
  await page.goto(memberPage);
  await page
    .getByRole("link", { name: /anmelden|Mitglied/i })
    .first()
    .click();
  await page.getByLabel("E-Mail-Adresse deines Abos").fill(who.email);
  await page.getByRole("button", { name: "Anmeldelink schicken" }).click();
  const mail = await waitForMail(who.email, /Anmeldelink/);
  await page.goto(linkFrom(mail, /\/abo\/anmelden\/[\w-]+/));
  await page.waitForURL(new RegExp(`${E2E_MEMBER_PRODUCT.slug}`));

  // Mitgliederrabatt 15 % im Korb und in der Kasse: 20,00 € → 17,00 € zzgl. Versand
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  const cart = page.getByRole("dialog", { name: "Warenkorb" });
  await expect(cart).toBeVisible();
  await expect(cart.getByText("17,00 €").first()).toBeVisible();
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const summary = page.getByRole("region", { name: "Deine Bestellung" });
  await expect(summary.getByText(/Mitgliederrabatt: 15 %/)).toBeVisible();
  await expect(page.getByLabel("E-Mail", { exact: true })).toHaveValue(who.email);
});
