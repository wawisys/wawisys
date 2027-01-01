import { expect, test } from "@playwright/test";
import { E2E_RESTOCK_PRODUCT as PRODUCT, SHOP } from "./constants";
import { blockForeignHosts, buyer, linkFrom, unique, waitForMail } from "./helpers";

/*
 * Abnahme C15 – Mail „Wieder da“: im Admin einschalten, im Shop an einer ausverkauften Größe
 * eintragen und per Mail-Link bestätigen. Der Artikel zeigt einen Wartenden. Nach dem Wareneingang
 * kommt genau eine Mail, ihr Link öffnet die Größe, und sie lässt sich kaufen.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Ausverkaufte Größe: eintragen, bestätigen, Wareneingang, Mail", async ({ page }, info) => {
  // Der Worker sieht einmal je Minute nach, wo wieder Ware da ist
  test.setTimeout(180_000);
  const size = info.project.name === "mobil" ? "S" : "XL";
  const who = buyer(`wieder-${unique(info)}`);

  await page.goto("/einstellungen/lager");
  await page.getByLabel("An ausverkauften Artikeln anbieten").check();
  await page
    .locator("form", { has: page.getByLabel("An ausverkauften Artikeln anbieten") })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByText(/^Eingeschaltet/)).toBeVisible();

  // Shop: Größe wählen und eintragen
  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}?variante=${PRODUCT.sku}-${size}`);
  await expect(page.getByText("Diese Variante ist leider ausverkauft.")).toBeVisible();
  const email = page.getByLabel("Bescheid bekommen, sobald der Artikel wieder da ist");
  await email.fill("keine-adresse");
  await page.getByRole("button", { name: "Benachrichtige mich" }).click();
  await expect(page.getByText("Bitte gib eine gültige E-Mail-Adresse ein.")).toBeVisible();
  await email.fill(who.email);
  await page.getByRole("button", { name: "Benachrichtige mich" }).click();
  await expect(page.getByText("Fast geschafft!")).toBeVisible();

  // Bestätigen per Mail-Link und Knopf
  const confirm = await waitForMail(who.email, /^Bitte bestätigen/);
  await page.goto(linkFrom(confirm, /\/wieder-da\/[\w-]+/));
  await page.getByRole("button", { name: "Ja, Bescheid geben" }).click();
  await expect(page.getByText(/^Danke! Sobald/)).toContainText(who.email);

  // Admin: ein Wartender an dieser Größe; dann Ware einbuchen
  await page.goto(`/artikel?q=${PRODUCT.sku}`);
  await page.getByRole("link", { name: PRODUCT.title }).filter({ visible: true }).first().click();
  await expect(page.locator("[data-wieder-da]")).toContainText(`${size}: 1`);
  await page.goto(`/lager?q=${PRODUCT.sku}-${size}`);
  await page.getByRole("link", { name: PRODUCT.title }).filter({ visible: true }).first().click();
  // „Buchen“ gibt es auch in der Liste – erst klicken, wenn das Journal offen ist
  await expect(page.getByRole("heading", { level: 1, name: "Lagerjournal" })).toBeVisible();
  await page.getByRole("button", { name: "Buchen" }).click();
  const sheet = page.getByRole("dialog", { name: "Bestand buchen" });
  await sheet.getByRole("button", { name: "Wareneingang", exact: true }).click();
  await sheet.getByLabel("Menge").fill("3");
  await sheet.getByRole("button", { name: "Wareneingang buchen" }).click();
  await expect(sheet).toBeHidden();

  // Genau eine Mail; der Link öffnet die Größe, kaufbar
  await expect(async () => {
    await waitForMail(who.email, /^Wieder da/);
  }).toPass({ timeout: 100_000 });
  const mail = await waitForMail(who.email, /^Wieder da/);
  expect(mail.subject).toContain(size);
  await page.goto(linkFrom(mail, /\/produkt\//));
  await expect(page.getByRole("button", { name: size, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "In den Warenkorb" }).first()).toBeEnabled();
  await expect(page.getByLabel("Bescheid bekommen, sobald der Artikel wieder da ist")).toHaveCount(
    0,
  );

  // Der Link aus der Bestätigungsmail gilt nicht mehr – die Adresse ist gelöscht
  await page.goto(linkFrom(confirm, /\/wieder-da\/[\w-]+/));
  await expect(page.getByText(/^Dieser Link gilt nicht mehr/)).toBeVisible();
});
