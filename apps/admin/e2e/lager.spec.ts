import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_PRODUCT } from "./constants";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  openSection,
  unique,
} from "./helpers";

/*
 * Abnahme „Menü und mehrere Lager“: links Lager, Bewertungen und Rabattcodes; unter Einstellungen
 * → Lager ein zweites Lager anlegen, Wareneingang dort buchen, umbuchen, Testkauf im Shop und
 * Storno. Andere Abläufe kaufen den Testartikel auch; gerechnet wird ab dem Stand beim Start.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Menü zeigt Lager, Bewertungen und Rabattcodes", async ({ page, isMobile }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" }).filter({ visible: true });
  if (isMobile) {
    // Handy: fünf Plätze unten, die übrigen Bereiche als Reiter
    await nav.getByRole("link", { name: "Artikel", exact: true }).click();
    const tabs = page.getByRole("navigation", { name: "Bereich" });
    await expect(tabs.getByRole("link", { name: "Lager" })).toBeVisible();
    await nav.getByRole("link", { name: "Kunden", exact: true }).click();
    await expect(tabs.getByRole("link", { name: "Bewertungen" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Rabattcodes" })).toBeVisible();
  } else {
    for (const label of ["Lager", "Bewertungen", "Rabattcodes"])
      await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  for (const label of ["Lager", "Bewertungen", "Rabattcodes"] as const)
    await openSection(page, label);
});

/** Bestand je Lager im Lagerjournal, z. B. { Hauptlager: 10, "E2E …": 5 } */
async function stockPerWarehouse(page: Page, names: string[]): Promise<number[]> {
  await page.reload();
  return Promise.all(
    names.map(async (name) =>
      Number(
        await page
          .getByRole("main")
          .getByRole("listitem")
          .filter({ hasText: new RegExp(`^${name}`) })
          .locator(".font-mono")
          .innerText(),
      ),
    ),
  );
}

/** Lager wählen – die Einträge heißen „Name (Bestand)“ */
async function chooseStore(select: Locator, name: string) {
  const value = await select.locator("option", { hasText: name }).getAttribute("value");
  await select.selectOption(value!);
}

async function book(
  page: Page,
  reason: "Wareneingang" | "Umbuchung",
  amount: number,
  from: string,
  to?: string,
) {
  await page.getByRole("button", { name: "Buchen" }).click();
  const sheet = page.getByRole("dialog", { name: "Bestand buchen" });
  await sheet.getByRole("button", { name: reason, exact: true }).click();
  await chooseStore(sheet.getByLabel(reason === "Umbuchung" ? "Von Lager" : "Lager"), from);
  if (to) await chooseStore(sheet.getByLabel("Nach Lager"), to);
  await sheet.getByLabel("Menge").fill(String(amount));
  await sheet
    .getByRole("button", { name: reason === "Umbuchung" ? "Umbuchen" : "Wareneingang buchen" })
    .click();
  await expect(sheet).toBeHidden();
}

test("zweites Lager: Wareneingang, Umbuchung, Testkauf und Storno", async ({ page }, info) => {
  const suffix = unique(info);
  const store = `E2E Außenlager ${suffix}`;

  // Einstellungen → Lager: zweites Lager anlegen
  await openSection(page, "Einstellungen");
  await page.getByRole("main").getByRole("link", { name: "Lager", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lager" })).toBeVisible();
  await page.getByRole("textbox", { name: "Name" }).fill(store);
  await page.getByRole("textbox", { name: "Ort" }).fill("Hamburg");
  await expect(page.getByRole("checkbox", { name: /^Für den Shop/ })).toBeChecked();
  await page.getByRole("button", { name: "Lager anlegen" }).click();
  await expect(page.getByRole("heading", { level: 2, name: store })).toBeVisible();

  // Lager → Testartikel → Journal
  await openSection(page, "Lager");
  await page.getByPlaceholder("Titel, SKU, EAN oder Lagerplatz").fill(E2E_PRODUCT.sku);
  await page.getByPlaceholder("Titel, SKU, EAN oder Lagerplatz").press("Enter");
  await page
    .getByRole("link", { name: new RegExp(E2E_PRODUCT.title) })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Lagerjournal" })).toBeVisible();
  // Andere Abläufe kaufen den Testartikel auch – darum relativ zum Stand beim Start rechnen
  const stores = ["Hauptlager", store];
  const [main] = await stockPerWarehouse(page, stores);

  // Wareneingang im neuen Lager, dann alles bis auf 1 Stück dorthin umbuchen
  await book(page, "Wareneingang", 5, store);
  expect(await stockPerWarehouse(page, stores)).toEqual([main, 5]);
  await book(page, "Umbuchung", main! - 1, "Hauptlager", store);
  const after = [1, main! + 4];
  expect(await stockPerWarehouse(page, stores)).toEqual(after);
  const journal = page.getByRole("main");
  await expect(journal.getByText(`Umbuchung · ${store}`)).toBeVisible();
  await expect(journal.getByText("Umbuchung · Hauptlager").first()).toBeVisible();
  const journalUrl = page.url();

  // Testkauf über beide Lager: 2 Stück – das Standard-Lager wird leer, 1 kommt aus dem neuen
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await expect(cart.getByRole("listitem").filter({ hasText: E2E_PRODUCT.title })).toContainText(
    "2",
  );
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, buyer(suffix));
  await page.goto(journalUrl);
  expect(await stockPerWarehouse(page, stores)).toEqual([0, main! + 3]);
  await expect(journal.getByText(`Verkauf · ${store}`)).toBeVisible();
  await expect(journal.getByText("Verkauf · Hauptlager").first()).toBeVisible();

  // Storno: Ware geht dorthin zurück, woher sie kam
  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Bestellung stornieren" }).click();
  await expect(page.getByText("Storniert").first()).toBeVisible();
  await page.goto(journalUrl);
  expect(await stockPerWarehouse(page, stores)).toEqual(after);
  await expect(journal.getByText(`Storno · ${store}`)).toBeVisible();
  await expect(journal.getByText("Storno · Hauptlager").first()).toBeVisible();

  // Alles zurück ins Hauptlager – die übrigen Abläufe verkaufen von dort
  await book(page, "Umbuchung", after[1]!, store, "Hauptlager");
  expect(await stockPerWarehouse(page, stores)).toEqual([main! + 5, 0]);
});
