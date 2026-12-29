import { expect, test } from "@playwright/test";
import { E2E_SET_SIZES } from "./constants";
import { acceptNextDialog, unique } from "./helpers";

/*
 * Abo-Plan nur für einzelne Varianten: im Plan-Formular unter einem Artikel mit Größen
 * „Nur bestimmte Varianten“ aufklappen, XL wählen, anlegen; nach dem Speichern ist die Auswahl
 * offen und nur XL gewählt. Der Plan wird am Ende wieder gelöscht.
 */
test("Abo-Plan nur für eine Variante", async ({ page }, info) => {
  const name = `E2E Varianten ${unique(info)}`;
  await page.goto("/einstellungen/abos/neu");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Rabatt: Prozent oder Betrag in €").first().fill("10");
  const row = page.getByRole("listitem").filter({ hasText: E2E_SET_SIZES.title });
  await row.getByText("Nur bestimmte Varianten").click();
  await row.getByRole("checkbox", { name: "XL", exact: true }).check();
  await page.getByRole("button", { name: "Abo-Plan anlegen" }).click();
  await expect(page.getByText("Abo-Plan angelegt.")).toBeVisible();

  const saved = page.getByRole("listitem").filter({ hasText: E2E_SET_SIZES.title });
  await expect(saved.getByText("Nur bestimmte Varianten (1 gewählt)")).toBeVisible();
  await expect(saved.getByRole("checkbox", { name: "XL", exact: true })).toBeChecked();
  await expect(saved.getByRole("checkbox", { name: "S", exact: true })).not.toBeChecked();

  acceptNextDialog(page);
  await page.getByRole("button", { name: "Abo-Plan löschen" }).click();
  await expect(page).toHaveURL(/\/einstellungen\/abos$/);
  await expect(page.getByText(name)).toHaveCount(0);
});
