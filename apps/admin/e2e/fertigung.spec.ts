import { expect, test } from "@playwright/test";
import { E2E_ASSEMBLY, E2E_ASSEMBLY_PARTS, SHOP } from "./constants";
import { addTestProductToCart, blockForeignHosts, buyer, checkout, unique } from "./helpers";

/*
 * Fertigung: „E2E Geschenkkorb“ wird ein vorproduziertes Set aus 1 × Tasse und 2 × Kaffee (5 bzw.
 * 7 Stück → reicht für 3). Im Lagerjournal werden 2 gefertigt; der Shop verkauft nur Gefertigtes
 * und bucht beim Kauf den Korb, nicht die Inhalte. Ein Korb wird wieder zerlegt. Die Artikel legt
 * global-setup.ts an.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

/** Große Bestandszahl oben im Lagerjournal */
const stockOf = (page: import("@playwright/test").Page) => page.locator("span.text-3xl");

test("Vorproduziert: fertigen, verkaufen, zerlegen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – der Bestand ist geteilt");
  const [tasse, kaffee] = E2E_ASSEMBLY_PARTS;

  // Admin: Artikel wird ein vorproduziertes Set
  await page.goto(`/artikel?q=${encodeURIComponent(E2E_ASSEMBLY.title)}`);
  await page
    .getByRole("link", { name: E2E_ASSEMBLY.title })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_ASSEMBLY.title })).toBeVisible();
  await page.getByRole("checkbox", { name: /Dieser Artikel ist ein Set/ }).check();
  await page.getByRole("radio", { name: /Vorproduziert/ }).check();
  await page.getByLabel("Inhalt 1").selectOption({ label: `${tasse.title} · ${tasse.sku}` });
  await page.getByLabel("Inhalt 2").selectOption({ label: `${kaffee.title} · ${kaffee.sku}` });
  await page.getByLabel("Menge 2").fill("2");
  await page.getByRole("button", { name: "Set speichern" }).click();
  await expect(page.getByText("Gespeichert – vorproduziert.")).toBeVisible();

  // Lagerjournal: Rezept, „reicht für 3“, zwei fertigen
  await page
    .locator("[data-vorproduziert]")
    .getByRole("link", { name: /Fertigen/ })
    .click();
  const card = page.locator("[data-fertigung]");
  await expect(card.getByRole("heading", { name: "Fertigung", exact: true })).toBeVisible();
  await expect(card.locator("[data-possible]")).toHaveAttribute("data-possible", "3");
  await expect(card.getByText(kaffee.title)).toBeVisible();
  await card.getByLabel("Menge").fill("2");
  await card.getByRole("button", { name: "Fertigen" }).click();
  await expect(card.getByText("2 Stück gefertigt.")).toBeVisible();
  await expect(card.locator("[data-possible]")).toHaveAttribute("data-possible", "1");
  await expect(stockOf(page)).toHaveText("2");
  // Lagerjournal: eine Zeile „Fertigung“ (+2) für den Korb
  await expect(page.locator("li p.font-medium", { hasText: /^Fertigung\b/ })).toHaveCount(1);

  // Shop: Inhalt steht auf der Produktseite; ein Korb wird gekauft
  await page.goto(`${SHOP}/produkt/${E2E_ASSEMBLY.slug}`);
  await expect(page.getByText("Im Set enthalten:")).toBeVisible();
  await expect(page.getByText(`2 × ${kaffee.title}`)).toBeVisible();
  await addTestProductToCart(page, E2E_ASSEMBLY.slug);
  await checkout(page, buyer(unique(info)));

  // Admin: Verkauf ging vom Korb; einen Korb zerlegen bringt die Inhalte zurück
  await page.goto(`/artikel?q=${encodeURIComponent(E2E_ASSEMBLY.title)}`);
  await page
    .getByRole("link", { name: E2E_ASSEMBLY.title })
    .filter({ visible: true })
    .first()
    .click();
  await page
    .locator("[data-vorproduziert]")
    .getByRole("link", { name: /Fertigen/ })
    .click();
  await expect(stockOf(page)).toHaveText("1");
  await expect(card.locator("[data-possible]")).toHaveAttribute("data-possible", "1");
  await card.getByText("Zerlegen", { exact: true }).first().click();
  await card.getByLabel("Stück zerlegen").fill("1");
  await card.getByRole("button", { name: "Zerlegen" }).click();
  await expect(card.getByText("1 Stück zerlegt")).toBeVisible();
  await expect(stockOf(page)).toHaveText("0");
  // 5 − 2 + 1 Tassen, 7 − 4 + 2 Kaffee → reicht wieder für 2
  await expect(card.locator("[data-possible]")).toHaveAttribute("data-possible", "2");
});
