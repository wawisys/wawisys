import { expect, test, type Page } from "@playwright/test";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme O1 – Zahlungserinnerungen bei Vorkasse: Einstellung unter Einstellungen → Zahlung
 * (prüft die Reihenfolge der Fristen), in der Bestellung „Zahlungserinnerung senden“ → Mail mit
 * Bankverbindung, Stand im Ablauf. Die Einstellung steht am Ende wieder auf aus – der Demo-Shop
 * soll im Dev-Betrieb keine alten Testbestellungen erinnern. Nur Desktop: gemeinsame Einstellung.
 */

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Einstellung der Firma – einmal reicht");
  await blockForeignHosts(context);
});

async function saveReminders(
  page: Page,
  values: { enabled: boolean; first: string; second: string; cancel: string },
) {
  await page.goto("/einstellungen/zahlung");
  const form = page.locator("form").filter({ hasText: "Zahlungserinnerungen" });
  await form
    .getByRole("checkbox", { name: /automatisch per Mail erinnern/ })
    .setChecked(values.enabled);
  await form.getByLabel("Erinnerung nach", { exact: true }).fill(values.first);
  await form.getByLabel("Letzte Erinnerung nach").fill(values.second);
  await form.getByLabel("Stornieren nach").fill(values.cancel);
  await form.getByRole("button", { name: "Speichern" }).click();
  return form;
}

test("Fristen einstellen, von Hand erinnern, Mail mit Bankverbindung", async ({ page }, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);

  try {
    // Reihenfolge wird geprüft
    let form = await saveReminders(page, { enabled: true, first: "7", second: "5", cancel: "" });
    await expect(form.getByRole("alert")).toHaveText(
      "Die letzte Erinnerung muss nach der ersten kommen.",
    );
    form = await saveReminders(page, { enabled: true, first: "5", second: "10", cancel: "" });
    await expect(form.getByText("Gespeichert – offene Vorkasse-Bestellungen")).toBeVisible();

    const cart = await addTestProductToCart(page);
    await cart.getByRole("link", { name: "Zur Kasse" }).click();
    const number = await checkout(page, who);

    await openOrder(page, number);
    await expect(
      page.getByText("Automatisch: Erinnerung nach 5 Tagen, letzte nach 10 Tagen."),
    ).toBeVisible();
    acceptNextDialog(page);
    await page.getByRole("button", { name: "Zahlungserinnerung senden" }).click();
    await expect(page.getByText("Zahlungserinnerung ist unterwegs.")).toBeVisible();
    await page.reload();
    await expect(page.getByText(/^An die Zahlung erinnert, zuletzt/)).toBeVisible();

    const mail = await waitForMail(
      who.email,
      new RegExp(`^(\\[Test\\] )?Zahlungserinnerung: Bestellung ${number}$`),
    );
    expect(mail.text).toContain(`Hallo ${who.name},`);
    expect(mail.text).toContain("IBAN:");
    expect(mail.text).toContain(`Verwendungszweck: Bestellung ${number}`);
    expect(mail.text).toContain("Sobald die Zahlung da ist, versenden wir.");

    // Zweite von Hand = letzte; ohne Storno-Frist ohne Termin
    acceptNextDialog(page);
    await page.getByRole("button", { name: "Zahlungserinnerung senden" }).click();
    await expect(page.getByText("Letzte Zahlungserinnerung ist unterwegs")).toBeVisible();
    await waitForMail(
      who.email,
      new RegExp(`^(\\[Test\\] )?Letzte Erinnerung: Bestellung ${number}$`),
    );

    // Aufräumen: stornieren
    acceptNextDialog(page);
    await page.getByRole("button", { name: "Bestellung stornieren" }).click();
    await expect(page.locator("main header")).toContainText("Storniert");
    await expect(page.getByRole("button", { name: "Zahlungserinnerung senden" })).toHaveCount(0);
  } finally {
    const form = await saveReminders(page, {
      enabled: false,
      first: "7",
      second: "14",
      cancel: "21",
    });
    await expect(form.getByText("automatische Zahlungserinnerungen sind aus")).toBeVisible();
  }
});
