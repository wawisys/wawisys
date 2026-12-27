import { expect, test, type Page } from "@playwright/test";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  linkFrom,
  openOrder,
  pdfText,
  unique,
  waitForMail,
} from "./helpers";

/*
 * Abnahme O2 – Kauf auf Rechnung mit Mahnwesen: Zahlart in Einstellungen → Zahlung einschalten,
 * Kunden freigeben (Zahlungsziel 30 Tage), im Shop per Mail-Link anmelden und auf Rechnung
 * bestellen, vor der Zahlung versenden, von Hand mahnen (Mail und PDF), unter „Offene Posten“
 * die Zahlung buchen. Die Zahlart steht am Ende wieder auf aus. Nur Desktop: gemeinsame
 * Einstellung der Firma.
 */

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Einstellung der Firma – einmal reicht");
  await blockForeignHosts(context);
});

async function saveInvoice(page: Page, values: { enabled: boolean; fee: string }) {
  await page.goto("/einstellungen/zahlung");
  const form = page.locator("form").filter({ hasText: "Mahnwesen" });
  await form
    .getByRole("checkbox", { name: "Kauf auf Rechnung für freigegebene Kunden anbieten" })
    .setChecked(values.enabled);
  await form.getByRole("checkbox", { name: /automatisch mahnen/ }).setChecked(false);
  await form.getByLabel("Zahlungsziel").fill("14");
  await form.getByLabel("Mahngebühr").fill(values.fee);
  await form.getByRole("button", { name: "Speichern" }).click();
  return form;
}

test("Freigeben, auf Rechnung bestellen, versenden, mahnen, Zahlung buchen", async ({
  page,
}, info) => {
  const suffix = unique(info);
  const who = buyer(suffix);

  try {
    let form = await saveInvoice(page, { enabled: true, fee: "50" });
    await expect(form.getByRole("alert")).toHaveText("Mahngebühr: 0 bis 40,00 €.");
    form = await saveInvoice(page, { enabled: true, fee: "2,50" });
    await expect(form.getByText(/^Gespeichert – freigegebene Kunden/)).toBeVisible();

    // Kunde anlegen und freigeben
    await page.goto("/kunden/neu");
    await page.getByLabel("Vorname").fill("Erika");
    await page.getByLabel("Nachname").fill(`Rechnung ${suffix}`);
    await page.locator("#company").fill("Muster KG");
    await page.getByLabel("E-Mail", { exact: true }).fill(who.email);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Kunde angelegt.")).toBeVisible();
    const terms = page.locator("form").filter({ hasText: "Darf auf Rechnung kaufen" });
    await terms.getByRole("checkbox", { name: "Darf auf Rechnung kaufen" }).check();
    await terms.getByLabel("Zahlungsziel").fill("30");
    await terms.getByLabel("Kreditlimit").fill("1.000,00");
    await terms.getByRole("button", { name: "Speichern" }).click();
    await expect(terms.getByText(/^Gespeichert – der Kunde kann/)).toBeVisible();

    // Shop: ohne Anmeldung nur der Hinweis, nach dem Mail-Link die Zahlart
    const cart = await addTestProductToCart(page);
    await cart.getByRole("link", { name: "Zur Kasse" }).click();
    await expect(page.getByRole("radio", { name: /Kauf auf Rechnung/ })).toHaveCount(0);
    await page.getByRole("link", { name: "Melde dich an" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Anmelden" })).toBeVisible();
    await page.getByLabel("E-Mail-Adresse").fill(who.email);
    await page.getByRole("button", { name: "Anmeldelink schicken" }).click();
    await expect(page.getByText(/für Kauf auf Rechnung freigeschaltet ist/)).toBeVisible();
    const login = await waitForMail(who.email, /Anmeldelink/);
    expect(login.text).toContain("auf Rechnung bestellen");
    await page.goto(linkFrom(login, /\/abo\/anmelden\/[\w-]+/));
    await page.waitForURL(/\/kasse$/);

    await expect(page.getByLabel("E-Mail", { exact: true })).toHaveValue(who.email);
    await page.getByRole("radio", { name: /Kauf auf Rechnung/ }).check();
    await expect(page.getByText("zahlbar innerhalb von 30 Tagen")).toBeVisible();
    await page.getByLabel("Vor- und Nachname").fill(who.name);
    await page.getByLabel("Straße und Hausnummer").fill("Teststraße 1");
    await page.getByLabel("PLZ").fill("20095");
    await page.getByLabel("Ort").fill("Hamburg");
    await page.getByRole("button", { name: /^Zahlungspflichtig/ }).click();
    await page.waitForURL(/\/bestellung\/[A-Za-z0-9_-]{20,}/);
    await expect(page.getByText("Auf Rechnung – wird vorbereitet")).toBeVisible();
    const number = Number(
      await page
        .getByText(/^Bestellnummer/)
        .locator("strong")
        .innerText(),
    );
    const confirmation = await waitForMail(
      who.email,
      new RegExp(`^(\\[Test\\] )?Deine Bestellung ${number}`),
    );
    expect(confirmation.text).toContain("innerhalb von 30 Tagen zahlbar");

    // Verwaltung: gleich versenden, Rechnung nennt das Zahlungsziel
    await openOrder(page, number);
    await expect(page.locator("main header")).toContainText("Auf Rechnung");
    await expect(page.getByText(/^Kauf auf Rechnung: Du kannst gleich versenden/)).toBeVisible();
    await page.getByRole("button", { name: "Als versendet markieren" }).click();
    await expect(page.getByText(/^Rechnung offen:/)).toBeVisible();
    await expect(page.locator("main header")).toContainText("Rechnung offen");
    const shipped = await waitForMail(
      who.email,
      new RegExp(`^(\\[Test\\] )?Deine Bestellung ${number} ist unterwegs$`),
    );
    expect(shipped.text).toMatch(/bis zum \d{1,2}\. \p{L}+ \d{4}/u);
    const invoice = page.getByRole("link", { name: /^Rechnung .+ \(PDF\)$/ });
    await expect(async () => {
      await page.reload();
      await expect(invoice).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    const invoicePdf = await page.request.get((await invoice.getAttribute("href"))!);
    expect(await pdfText(await invoicePdf.body())).toContain("Bitte überweise den Betrag bis");

    // Von Hand mahnen: Zahlungserinnerung, dann 1. Mahnung mit Gebühr
    acceptNextDialog(page);
    await page.getByRole("button", { name: "Zahlungserinnerung senden" }).click();
    await expect(
      page.getByText(/^Zahlungserinnerung ist unterwegs – neue Frist bis/),
    ).toBeVisible();
    const reminder = await waitForMail(
      who.email,
      new RegExp(`^(\\[Test\\] )?Zahlungserinnerung: Rechnung `),
    );
    expect(reminder.text).toContain("findest du im Anhang");
    await page.reload();
    acceptNextDialog(page);
    await page.getByRole("button", { name: "1. Mahnung senden" }).click();
    await expect(page.getByText(/^1\. Mahnung ist unterwegs/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/davon 2,50\s€ Mahngebühren/)).toBeVisible();
    const letter = page.getByRole("link", { name: /^1\. Mahnung vom .+ \(PDF\)$/ });
    const letterPdf = await page.request.get((await letter.getAttribute("href"))!);
    expect(letterPdf.headers()["content-type"]).toBe("application/pdf");
    const text = await pdfText(await letterPdf.body());
    expect(text).toContain("1. Mahnung");
    expect(text).toContain("Mahngebühr (1. Mahnung)");

    // Offene Posten: Zahlung buchen
    await page.goto("/bestellungen");
    await page.getByRole("link", { name: "Offene Posten" }).click();
    const row = page.getByRole("listitem").filter({ hasText: `${number} · ${who.name}` });
    await expect(row.getByText("1. Mahnung", { exact: true })).toBeVisible();
    // Teilzahlung (O3): 10 € – die Zeile bleibt mit dem Rest
    await row.getByLabel("Betrag").fill("10,00");
    acceptNextDialog(page);
    await row.getByRole("button", { name: "Zahlung eingegangen" }).click();
    await expect(row.getByText(/^Teilzahlung gebucht – offen bleiben/)).toBeVisible();
    await expect(row.getByText(/10,00\s€ bezahlt/)).toBeVisible();
    // Den Rest schlägt das Feld vor
    acceptNextDialog(page);
    await row.getByRole("button", { name: "Zahlung eingegangen" }).click();
    // Bezahlt: die Zeile verschwindet aus den offenen Posten
    await expect(row).toHaveCount(0);
    await openOrder(page, number);
    await expect(page.locator("main header")).toContainText("Versendet");
    await expect(page.locator("main header")).not.toContainText("Rechnung offen");
    await expect(page.getByText("Zahlungseingänge")).toBeVisible();
    await expect(page.getByRole("button", { name: "Zurücknehmen" })).toHaveCount(2);
  } finally {
    const form = await saveInvoice(page, { enabled: false, fee: "2,50" });
    await expect(form.getByText("Gespeichert – Kauf auf Rechnung ist aus.")).toBeVisible();
  }
});
