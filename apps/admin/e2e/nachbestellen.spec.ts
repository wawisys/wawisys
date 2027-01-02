import { expect, test } from "@playwright/test";
import { E2E_REORDER } from "./constants";
import { acceptNextDialog, blockForeignHosts, unique, waitForMail } from "./helpers";

/*
 * Abnahme M21 – Nachbestellen: Lieferant mit eigener Mailvorlage, Regel (ab 5 → 20 Stück),
 * einschalten, „Jetzt prüfen“ legt eine Bestellung zur Freigabe an, freigegeben geht sie mit der
 * Vorlage und PDF raus, eine zweite Prüfung bestellt nichts doppelt. Danach dieselbe Regel mit
 * „Sofort senden“ an eine andere Adresse.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Nachbestellen mit Freigabe und sofort", async ({ page }, info) => {
  const product = E2E_REORDER[info.project.name as keyof typeof E2E_REORDER];
  const id = unique(info).toLowerCase();
  const supplier = `E2E Großhandel ${id}`;
  const mail = `e2e-nb-${id}@wawisys.test`;
  const other = `e2e-nb-lager-${id}@wawisys.test`;

  await page.goto("/einkauf/lieferanten/neu");
  await page.getByLabel("Name").fill(supplier);
  await page.getByLabel("E-Mail für Bestellungen").fill(mail);
  await page.getByLabel("Deine Kundennummer dort").fill("K-4711");
  await page.getByRole("button", { name: "Lieferant anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: supplier })).toBeVisible();

  // Eigene Vorlage: ohne {{positionen}} abgelehnt, der Text bleibt stehen
  await page.getByRole("link", { name: "Vorlage anpassen" }).click();
  await page.getByLabel("Betreff").fill("Nachschub {{nummer}}");
  await page.getByLabel("Text", { exact: true }).fill("Moin,");
  await page.getByRole("button", { name: "Vorlage speichern" }).click();
  await expect(page.getByText(/Im Text fehlt \{\{positionen\}\}/)).toBeVisible();
  await expect(page.getByLabel("Text", { exact: true })).toHaveValue("Moin,");
  await page
    .getByLabel("Text", { exact: true })
    .fill("Moin,\n\n{{positionen}}\n\nKundennummer {{kundennummer}}");
  await page.getByRole("button", { name: "Vorlage speichern" }).click();
  await expect(page.getByText("Vorlage gespeichert.")).toBeVisible();
  await expect(page.locator("[data-vorschau]")).toContainText("Nachschub EK-1005");

  // Regel über die Artikelsuche
  await page.goto("/automat/nachbestellen");
  await page.getByLabel("Artikel für eine neue Regel").fill(product.sku);
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.getByRole("link", { name: new RegExp(product.sku) }).click();
  await page.getByLabel("Mindestbestand").fill("5");
  await page.getByLabel("Bestellmenge").fill("20");
  await page
    .getByLabel("Lieferant", { exact: true })
    .selectOption({ label: `${supplier} (${mail})` });
  await page.getByRole("button", { name: "Regel speichern" }).click();
  await expect(page.getByText("Regel gespeichert.")).toBeVisible();

  // Einschalten und gleich prüfen
  await page.goto("/automat/nachbestellen");
  const status = page.locator("[data-nachbestellen-status]");
  await status.getByLabel("Nachbestellen").selectOption("ja");
  await status.getByRole("button", { name: "Speichern" }).click();
  await expect(status.getByText("An · täglich 7 Uhr")).toBeVisible();
  const rule = page.locator(`[data-regel="${product.sku}"]`);
  await expect(rule.getByText("wird nachbestellt")).toBeVisible();
  const check = async () => {
    acceptNextDialog(page);
    await status.getByRole("button", { name: "Jetzt prüfen" }).click();
  };
  await check();
  await expect(
    status.getByText(new RegExp(`Wartet auf Freigabe: EK-\\d+ bei ${supplier}`)),
  ).toBeVisible();
  const draft = page.locator("[data-nachbestellung]").filter({ hasText: supplier });
  await expect(draft.getByText(`20 × ${product.title}`)).toBeVisible();
  await expect(rule.getByText("20 bestellt")).toBeVisible();
  await page.screenshot({ path: info.outputPath("nachbestellen.png"), fullPage: true });

  // Freigeben: Mail mit eigener Vorlage und PDF
  acceptNextDialog(page);
  await draft.getByRole("button", { name: "Freigeben und senden" }).click();
  await expect(draft).toHaveCount(0);
  const sent = await waitForMail(mail, /^Nachschub EK-\d+$/);
  expect(sent.text).toContain(`20 × ${product.title} (unsere Art.-Nr. ${product.sku})`);
  expect(sent.text).toContain("Kundennummer K-4711");
  expect(sent.attachments.join()).toMatch(/\.pdf$/);

  // Offen: nichts doppelt
  await check();
  await expect(status.getByText(/gerade ist nichts nachzubestellen/)).toBeVisible();

  // Bestellung stornieren, Regel auf „Sofort senden“ mit anderer Adresse
  await page.goto("/einkauf");
  await page
    .getByRole("link", { name: new RegExp(supplier) })
    .first()
    .click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: /stornieren/i }).click();
  await expect(page.locator("main header").getByText("Storniert")).toBeVisible();
  await page.goto("/automat/nachbestellen");
  await rule.getByRole("link").click();
  await page.getByLabel(/Sofort senden/).check();
  await page.getByLabel("Andere E-Mail-Adresse").fill(other);
  await page.getByRole("button", { name: "Regel speichern" }).click();
  await expect(page.getByText("Regel gespeichert.")).toBeVisible();
  await page.goto("/automat/nachbestellen");
  await check();
  await expect(status.getByText(new RegExp(`Verschickt: EK-\\d+ bei ${supplier}`))).toBeVisible();
  await waitForMail(other, /^Nachschub EK-\d+$/);
  await page.goto("/automat/protokoll");
  await expect(page.getByText(new RegExp(`an ${other} geschickt`))).toBeVisible();

  // Am Artikel im Lager steht die Regel, danach wieder ausschalten
  await page.goto("/automat/nachbestellen");
  await status.getByLabel("Nachbestellen").selectOption("nein");
  await status.getByRole("button", { name: "Speichern" }).click();
  await expect(status.getByText("Aus", { exact: true }).first()).toBeVisible();
  await rule.getByRole("link").click();
  await expect(page).toHaveURL(/\/automat\/nachbestellen\/[0-9a-f-]{36}/);
  await page.getByRole("link", { name: product.title }).click();
  await expect(page).toHaveURL(/\/lager\//);
  await expect(page.getByText(`20 Stück bei ${supplier}`)).toBeVisible();
});
