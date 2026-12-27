import { expect, test } from "@playwright/test";
import { E2E_AUTOMAT_PRODUCT as PRODUCT } from "./constants";
import { acceptNextDialog, blockForeignHosts } from "./helpers";

/*
 * Abnahme KI Automat Sprint 3: Testlauf → Vorschlag (feste Regeln, Standardtext ohne Gateway) →
 * Freigabe → Protokoll; „Alles anhalten“ stoppt; nur Inhaber ändern Modus, die Änderung steht im
 * Protokoll. Lokal ist kein KI-Gateway eingerichtet – genau der Fall „bei abgeschalteter KI“.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("KI Automat im Menü (Handy: über Einstellungen)", async ({ page, isMobile }) => {
  if (isMobile) {
    await page.goto("/mehr");
    await page.getByRole("link", { name: "KI Automat" }).click();
  } else {
    await page.goto("/");
    await page.getByRole("link", { name: "KI Automat" }).first().click();
  }
  await expect(page.getByRole("heading", { name: "MHD-Wochenangebot" })).toBeVisible();
});

test("Testlauf, Freigabe, Anhalten, Einstellungen, Protokoll", async ({ page }, info) => {
  // Ein Lauf je Woche und Shop – zwei Projekte gleichzeitig kämen sich in die Quere
  test.skip(info.project.name !== "desktop", "Ein Lauf je Woche – einmal reicht");
  await page.goto("/automat");
  await expect(page.getByRole("heading", { name: "MHD-Wochenangebot" })).toBeVisible();
  await expect(page.getByText("Aus", { exact: true })).toBeVisible();

  // Testlauf: die teure Charge gewinnt; ohne Gateway der Standardtext
  await page.getByRole("button", { name: "Testlauf jetzt" }).click();
  const run = page.locator("section, div").filter({
    has: page.getByRole("heading", { name: /^Lauf dieser Woche/ }),
  });
  await expect(run.getByText("Wartet auf Freigabe").first()).toBeVisible();
  await expect(run.getByText(new RegExp(`^${PRODUCT.title}:`)).first()).toBeVisible();
  await expect(run.getByText(/799,20\s€ statt 999,00\s€/).first()).toBeVisible();
  await expect(run.getByText(/^20 % günstiger, weil das MHD am/).first()).toBeVisible();
  await expect(run.getByText(`Diese Woche günstiger: ${PRODUCT.title}`).first()).toBeVisible();
  await expect(run.getByText(/Fester Standardtext – KI nicht eingerichtet/).first()).toBeVisible();
  // Kein zweiter Testlauf in derselben Woche
  await expect(page.getByRole("button", { name: "Testlauf jetzt" })).toHaveCount(0);

  await page.getByRole("button", { name: "Freigeben" }).click();
  // Vor der Live-Zeit „Freigegeben“, danach gleich „Live“ (Testlauf nach Donnerstag 8 Uhr)
  await expect(run.getByText(/^(Freigegeben|Live)$/).first()).toBeVisible();

  // Alles anhalten: Lauf gestoppt, ein schon laufendes Angebot endet
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Alles anhalten" }).click();
  await expect(page.getByText(/^Angehalten seit/)).toBeVisible();
  await expect(run.getByText("Gestoppt").first()).toBeVisible();

  // Einstellungen: Modus ändern (nur Inhaber), im Protokoll mit Namen
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/einstellungen"]').click();
  await page.getByRole("radio", { name: /Vollautomatisch/ }).check();
  await page.getByLabel("Live gehen: Tag").selectOption({ label: "Montag" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/nach dem Vorbereiten liegen/)).toBeVisible();
  await page.getByLabel("Live gehen: Tag").selectOption({ label: "Donnerstag" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  await page.locator('nav[aria-label="KI Automat"] a[href="/automat/protokoll"]').click();
  for (const text of [
    "Testlauf gestartet",
    /^Vorschlag: E2E Automatenkekse, Charge E2E-AUTO-1/,
    "Freigegeben",
    /^Alles angehalten/,
    "MHD-Wochenangebot: Modus auf „Vollautomatisch“",
  ])
    await expect(page.getByText(text).first()).toBeVisible();

  // Fortsetzen (Inhaber)
  await page.locator('nav[aria-label="KI Automat"] a[href="/automat"]').click();
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.getByText(/^An · Vollautomatisch|^Aus$/).first()).toBeVisible();
});
