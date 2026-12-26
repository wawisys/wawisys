import { expect, test } from "@playwright/test";
import { blockForeignHosts, unique } from "./helpers";

/*
 * Artikel-Import mit Lieferanten-Spalten (Sprint K5): CSV hochladen, Zuordnung wird erkannt, der
 * Probelauf nennt den neuen Lieferanten, nach dem Import steht er unter Einkauf → Lieferanten.
 * Chargen (M4): dieselbe SKU in zwei Zeilen mit je einer Charge – beide liegen danach im Lager.
 * Nur Desktop: ein Durchlauf reicht.
 */

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Durchlauf reicht");
  await blockForeignHosts(context);
});

test("Artikel-Import legt Lieferant, Einkaufspreis und Chargen an", async ({ page }, info) => {
  const suffix = unique(info);
  const supplier = `E2E Röstwerk ${suffix}`;
  const sku = `E2E-IMP-${suffix}`;
  const csv = [
    "Artikelname;Artikelnummer;Preis;Lieferant;EK netto;Mindestmenge;Charge;MHD;Bestand",
    `E2E Importkaffee ${suffix};${sku};9,90;${supplier};4,50;6;E2E-L1;31.12.2030;4`,
    `E2E Importkaffee ${suffix};${sku};;;;;E2E-L2;30.06.2031;2`,
  ].join("\n");

  await page.goto("/artikel/import");
  await page.locator('input[type="file"]').setInputFiles({
    name: "artikel.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.waitForURL(/\/artikel\/import\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Probelauf" }).click();
  await expect(page.getByText(/^Neuer Lieferant wird angelegt/)).toContainText(supplier);
  await page.getByRole("button", { name: "3. Import starten" }).click();
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("1 Lieferant wurde neu angelegt")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });

  await page.goto("/einkauf/lieferanten");
  await page.getByRole("link", { name: supplier }).filter({ visible: true }).first().click();
  await expect(page.getByText(sku).first()).toBeVisible();
  await expect(page.getByText("4,50").first()).toBeVisible();

  // Chargen im Lagerjournal, Chargenpflicht an
  await page.goto(`/lager?q=${sku}`);
  await page
    .getByRole("link", { name: `E2E Importkaffee ${suffix}` })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("link", { name: /E2E-L1/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /E2E-L2/ }).first()).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Chargenpflicht/ })).toBeChecked();
});
