import { expect, test } from "@playwright/test";
import { blockForeignHosts } from "./helpers";

/*
 * Menü-Editor: Positionen (1, 1.1 …), Untermenüs mit Hinweis auf den Hauptpunkt und Einfügen direkt
 * ins Untermenü. Der Test speichert nicht – das Menü des Test-Shops bleibt, wie es ist.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Untermenü: Eintrag direkt einfügen, Position und Hauptpunkt sichtbar", async ({ page }) => {
  await page.goto("/menue");
  await expect(page.getByRole("heading", { name: "Menü", exact: true })).toBeVisible();

  const place = page.getByLabel("Einfügen in", { exact: true });
  // Erster Hauptpunkt ist „1 …“
  const first = await place.locator("option").nth(1).textContent();
  expect(first).toMatch(/^Untermenü von 1 /);
  await place.selectOption({ index: 1 });
  await page.getByLabel("Art", { exact: true }).selectOption({ label: "Eigener Link" });
  await page.getByRole("button", { name: "Hinzufügen" }).click();

  const parent = first!.replace(/^Untermenü von 1 /, "").replace(/ \(voll\)$/, "");
  await expect(page.getByText(`Untermenü von „${parent}“`).first()).toBeVisible();
  await expect(page.getByText(/Untermenü mit \d+ Eintr/).first()).toBeVisible();
  await expect(page.getByText("1.1", { exact: true })).toBeVisible();
  await expect(page.getByText("Nicht gespeicherte Änderungen")).toBeVisible();
});
