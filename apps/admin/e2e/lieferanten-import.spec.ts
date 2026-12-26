import { expect, test } from "@playwright/test";
import { blockForeignHosts, unique } from "./helpers";

/*
 * Lieferanten per Datei (Sprint K6): CSV wählen, Spalten werden erkannt, der Probelauf nennt
 * neue Lieferanten und lässt die fehlerhafte Zeile aus; ein zweiter Import ergänzt.
 * Nur Desktop: ein Durchlauf reicht.
 */

test.beforeEach(async ({ context }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Durchlauf reicht");
  await blockForeignHosts(context);
});

test("Lieferanten-Import legt an, lässt Fehler aus und ergänzt", async ({ page }, info) => {
  const suffix = unique(info);
  const name = `E2E Mühle ${suffix}`;
  const upload = async (csv: string[]) => {
    await page.locator('input[type="file"]').setInputFiles({
      name: "lieferanten.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv.join("\n")),
    });
    await expect(page.getByText(/^2\. Spalten/)).toBeVisible();
    await page.getByRole("button", { name: "Probelauf" }).click();
  };

  await page.goto("/einkauf/lieferanten");
  await page.getByRole("link", { name: "Importieren" }).click();
  await upload([
    "Lieferant;E-Mail;Ort;Lieferzeit",
    `${name};muehle-${suffix}@example.test;Hamburg;7 Tage`,
    `E2E Kaputt ${suffix};keine-mail;;`,
  ]);
  await expect(page.getByText("Werden angelegt:").locator("..")).toContainText(name);
  await expect(page.getByText(/Zeile 3/)).toBeVisible();
  await expect(page.getByText(/keine gültige Adresse/)).toBeVisible();
  await page.getByRole("button", { name: "1 Lieferanten übernehmen" }).click();
  await expect(
    page.getByText(/1 Lieferant angelegt, 0 ergänzt, 1 Zeile mit Fehlern/),
  ).toBeVisible();

  // Zweiter Import: gleicher Name, nur der Ort – der Rest bleibt
  await page.goto("/einkauf/lieferanten/import");
  await upload(["Lieferant;Ort", `${name.toUpperCase()};Bremen`]);
  await expect(page.getByText(/Gibt es schon/).locator("..")).toContainText(name);
  await page.getByRole("button", { name: "1 Lieferanten übernehmen" }).click();
  await expect(page.getByText(/0 Lieferanten angelegt, 1 ergänzt/)).toBeVisible();

  await page.goto("/einkauf/lieferanten");
  await page.getByRole("link", { name }).filter({ visible: true }).first().click();
  await expect(page.getByLabel("Ort", { exact: true })).toHaveValue("Bremen");
  await expect(page.getByLabel("E-Mail für Bestellungen")).toHaveValue(
    `muehle-${suffix.toLowerCase()}@example.test`,
  );
  await expect(page.getByLabel(/Lieferzeit/)).toHaveValue("7");
});
