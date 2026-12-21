import { expect, test } from "@playwright/test";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  unique,
} from "./helpers";
import { withOwner } from "./db";

/*
 * Abnahme Sprint H2 „DATEV-Export“: Testkauf bis zur Rechnung, unter Einstellungen →
 * Buchhaltung Berater- und Mandantennummer speichern, dann Buchungsstapel (CSV) und Belege (ZIP)
 * für heute laden. Testartikel 20,00 € + Versand 4,90 € = 24,90 €, 19 %.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

test("Buchungsstapel und Belege für den Steuerberater", async ({ page }, info) => {
  // Rechnung erzeugen
  await addTestProductToCart(page);
  const number = await checkout(page, buyer(unique(info)));
  // Vorbereitung: Im Demo-Shop sind es Testbestellungen, deren Rechnungen nicht in den Stapel
  // gehören – diese als echte zählen lassen, dann entsteht eine RE-Rechnung (Teardown räumt sie weg)
  await withOwner(
    (sql) => sql`update orders set test = false where number = ${number} and email like 'e2e-%'`,
  );
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Als versendet markieren" }).click();
  const invoice = page.getByRole("link", { name: /^Rechnung .+ \(PDF\)$/ });
  await expect(async () => {
    await page.reload();
    await expect(invoice).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  const display = (await invoice.innerText()).match(/Rechnung (\S+)/)![1]!;
  expect(display).toMatch(/^RE-\d+$/);

  // Angaben für DATEV
  await page.goto("/mehr");
  await page.getByRole("link", { name: "Buchhaltung (DATEV)" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Buchhaltung" })).toBeVisible();
  await page.getByLabel("Beraternummer").fill("29098");
  await page.getByLabel("Mandantennummer").fill("55003");
  await page.getByLabel("Kontenrahmen").selectOption("SKR04");
  await expect(page.getByLabel("Erlöse 19 %")).toHaveValue("4400");
  await page.getByLabel("Kontenrahmen").selectOption("SKR03");
  await expect(page.getByLabel("Erlöse 19 %")).toHaveValue("8400");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  const day = today();

  // Buchungsstapel
  const csv = await page.request.get(
    `/einstellungen/buchhaltung/export?von=${day}&bis=${day}&art=datev`,
    { maxRedirects: 0 },
  );
  // Ohne Umleitung: sonst stünde der Fehlercode in der Adresse
  expect(csv.headers()["location"] ?? "").toBe("");
  expect(csv.headers()["content-type"]).toContain("windows-1252");
  expect(csv.headers()["content-disposition"]).toContain(
    `EXTF_Buchungsstapel_${day.replaceAll("-", "")}_${day.replaceAll("-", "")}.csv`,
  );
  const lines = (await csv.body()).toString("latin1").split("\r\n");
  expect(lines[0]).toMatch(
    /^"EXTF";700;21;"Buchungsstapel";13;\d{17};;"RE";"wawisys";"";29098;55003;/,
  );
  expect(lines[1]).toMatch(/^Umsatz \(ohne Soll\/Haben-Kz\);/);
  const row = lines.find((l) => l.includes(`"${display}"`));
  expect(row).toMatch(/^24,90;"S";"EUR";;;;10000;8400;"";\d{4};/);

  // Belege als ZIP mit dem Stapel und der PDF
  const zip = await page.request.get(
    `/einstellungen/buchhaltung/export?von=${day}&bis=${day}&art=belege`,
  );
  expect(zip.headers()["content-type"]).toBe("application/zip");
  const body = await zip.body();
  expect(body.subarray(0, 2).toString()).toBe("PK");
  expect(body.includes(Buffer.from(`Rechnungen/Rechnung-${display}.pdf`))).toBe(true);

  // Über das Wirtschaftsjahr hinaus: Hinweis auf der Seite
  await page.goto("/einstellungen/buchhaltung/export?von=2025-12-01&bis=2026-01-31&art=datev");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    /über das Wirtschaftsjahr hinaus/,
  );
});
