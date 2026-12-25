import { expect, test } from "@playwright/test";
import { E2E_PRODUCT, E2E_SET_PARTS, SHOP } from "./constants";
import {
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  linkFrom,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme C13 – Merkliste und „Erneut bestellen“: als Gast zwei Artikel merken und bestellen,
 * dann ein Konto anlegen – die Merkliste wandert mit. Im Konto „Erneut bestellen“ öffnet den
 * Warenkorb mit dem Artikel der Bestellung. Im Admin steht, wie oft der Artikel gemerkt ist.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

const ZANGE = E2E_SET_PARTS[0];

test("Merkliste als Gast, Übernahme ins Konto, erneut bestellen", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(`merk-${suffix}`);
  const password = `merk-${suffix}-passwort`;

  // Als Gast merken: Produktseite (Herz am Titel)
  await page.goto(`${SHOP}/produkt/${E2E_PRODUCT.slug}`);
  const heart = page.getByRole("button", { name: `„${E2E_PRODUCT.title}“ merken` }).first();
  await heart.click();
  await expect(
    page.getByRole("button", { name: `„${E2E_PRODUCT.title}“ von der Merkliste nehmen` }).first(),
  ).toHaveAttribute("aria-pressed", "true");
  await page.goto(`${SHOP}/produkt/${ZANGE.slug}`);
  await page
    .getByRole("button", { name: `„${ZANGE.title}“ merken` })
    .first()
    .click();
  await expect(page.getByRole("link", { name: "Merkliste, 2 Artikel" })).toBeVisible();

  await page.getByRole("link", { name: "Merkliste, 2 Artikel" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Merkliste" })).toBeVisible();
  await expect(page.getByText("Deine Merkliste liegt in diesem Browser.")).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(E2E_PRODUCT.title) })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(ZANGE.title) })).toBeVisible();

  // Bestellen als Gast
  await addTestProductToCart(page);
  const number = await checkout(page, who);

  // Konto anlegen: Link per Mail, Passwort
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
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen").fill(password);
  await page.getByRole("button", { name: "Passwort festlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mein Konto" })).toBeVisible();

  // Die Gast-Merkliste ist jetzt die des Kontos
  const wishlist = page.locator("section", {
    has: page.getByRole("heading", { name: "Merkliste" }),
  });
  await expect(wishlist).toContainText("2 Artikel gemerkt, auf allen Geräten.");
  await expect(page.getByRole("link", { name: "Merkliste, 2 Artikel" })).toBeVisible();

  // Erneut bestellen: Warenkorb öffnet sich mit dem Artikel der Bestellung
  const orders = page.locator("section", {
    has: page.getByRole("heading", { name: "Bestellungen" }),
  });
  const row = orders.locator("li", {
    has: page.getByRole("link", { name: new RegExp(`Bestellung ${number}\\b`) }),
  });
  await row.getByRole("button", { name: "Erneut bestellen" }).click();
  const cart = page.getByRole("dialog", { name: "Warenkorb" });
  await expect(cart).toBeVisible();
  await expect(cart).toContainText(E2E_PRODUCT.title);
  await expect(row.getByRole("status")).toContainText("1 Artikel liegt im Warenkorb");

  // Auf der Merkliste einen Artikel herausnehmen
  await page.goto(`${SHOP}/merkliste`);
  await expect(page.getByText("Deine Merkliste liegt in diesem Browser.")).toHaveCount(0);
  await page.getByRole("button", { name: `„${ZANGE.title}“ von der Merkliste nehmen` }).click();
  await expect(page.getByRole("link", { name: "Merkliste, 1 Artikel" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(ZANGE.title) })).toHaveCount(0);

  // Admin: Spalte „Gemerkt“ und Sortierung
  await page.goto("/artikel?sortierung=gemerkt");
  if (info.project.name === "desktop")
    await expect(page.getByRole("columnheader", { name: "Gemerkt" })).toBeVisible();
  else await expect(page.getByText(/\d+× gemerkt/).first()).toBeVisible();
  await page.goto("/artikel?q=E2E-TEST-1");
  await page.getByRole("link", { name: E2E_PRODUCT.title }).first().click();
  await expect(page.getByText(/Im Shop .* auf die Merkliste gesetzt\./)).toBeVisible();
});
