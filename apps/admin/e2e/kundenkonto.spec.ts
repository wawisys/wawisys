import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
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
 * Abnahme C11 – Kundenkonto im Shop: als Gast bestellen, dann unter „Mein Konto“ einen Link
 * anfordern, Passwort festlegen; die Gastbestellung steht im Konto. Adresse speichern, abmelden,
 * mit falschem und richtigem Passwort anmelden; die Kasse ist danach vorausgefüllt.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Kundenkonto: Link, Passwort, Bestellungen, Adresse in der Kasse", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);
  const password = `konto-${suffix}-passwort`;

  await addTestProductToCart(page);
  await page.goto(`${SHOP}/kasse`);
  await expect(page.getByText("Schon ein Konto?")).toBeVisible();
  const number = await checkout(page, who);

  // Konto anlegen: Link per Mail
  await page.goto(`${SHOP}/konto`);
  await expect(page.getByRole("heading", { level: 1, name: "Mein Konto" })).toBeVisible();
  const linkSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Neu hier oder Passwort vergessen?" }),
  });
  await linkSection.getByLabel("E-Mail-Adresse").fill(who.email);
  await linkSection.getByRole("button", { name: "Link per Mail schicken" }).click();
  await expect(linkSection.getByRole("status")).toContainText(who.email);

  const mail = await waitForMail(who.email, /Kundenkonto/);
  // Erst der Knopf löst den Link ein (Mail-Scanner verbrauchen ihn nicht)
  await page.goto(linkFrom(mail, /\/konto\/link\/[\w-]+/));
  await page.getByRole("button", { name: "Jetzt anmelden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Passwort festlegen" })).toBeVisible();
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen").fill(`${password}x`);
  await page.getByRole("button", { name: "Passwort festlegen" }).click();
  await expect(page.getByText("Die beiden Passwörter sind nicht gleich.")).toBeVisible();
  // Nach einem Fehler leert der Browser die Passwortfelder – beide neu eingeben
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen").fill(password);
  await page.getByRole("button", { name: "Passwort festlegen" }).click();

  // Konto: die Gastbestellung ist da
  await expect(page.getByText(/^Dein Passwort ist gespeichert\./)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Mein Konto" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(`Bestellung ${number}\\b`) }),
  ).toBeVisible();

  // Adresse speichern
  const profile = page.locator("section", {
    has: page.getByRole("heading", { name: "Name und Adressen" }),
  });
  await profile.getByLabel("Vorname", { exact: true }).fill("Kora");
  await profile.getByLabel("Nachname", { exact: true }).fill(`Konto ${suffix}`);
  await profile.getByLabel("Vor- und Nachname").fill(`Kora Konto ${suffix}`);
  await profile.getByLabel("Straße und Hausnummer").fill("Kontoweg 5");
  await profile.getByLabel("PLZ").fill("10115");
  await profile.getByLabel("Ort").fill("Berlin");
  await profile.getByRole("button", { name: "Speichern" }).click();
  await expect(profile.getByText(/^Gespeichert\./)).toBeVisible();

  // Abmelden, falsches und richtiges Passwort
  await page.getByRole("button", { name: "Abmelden" }).click();
  const login = page.locator("section", { has: page.getByRole("heading", { name: "Anmelden" }) });
  await login.getByLabel("E-Mail-Adresse").fill(who.email);
  await login.getByLabel("Passwort").fill("falsches-passwort");
  await login.getByRole("button", { name: "Anmelden" }).click();
  await expect(login.getByText("E-Mail-Adresse oder Passwort stimmen nicht.")).toBeVisible();
  await login.getByLabel("Passwort").fill(password);
  await login.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByText(`Angemeldet als ${who.email}`, { exact: false })).toBeVisible();

  // Kasse vorausgefüllt
  await addTestProductToCart(page);
  await page.goto(`${SHOP}/kasse`);
  await expect(page.getByLabel("E-Mail", { exact: true })).toHaveValue(who.email);
  await expect(page.getByLabel("Straße und Hausnummer")).toHaveValue("Kontoweg 5");
  await expect(page.getByLabel("Vor- und Nachname")).toHaveValue(`Kora Konto ${suffix}`);
  await expect(page.getByText("Schon ein Konto?")).toHaveCount(0);
});
