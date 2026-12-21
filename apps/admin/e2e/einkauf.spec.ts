import { expect, test } from "@playwright/test";
import { E2E_PURCHASE, E2E_SUPPLIER } from "./constants";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme Phase K „Einkauf“: Lieferant anlegen und den Testkaffee (2 Stück) mit EK und
 * Mindestmenge 6 zuordnen, Mindestbestand 5 → Bestellvorschlag 8 (bis 2 × 5). Daraus wird ein
 * Entwurf, er wird bestellt, und zwei Wareneingänge (5, dann 3) bringen den Bestand auf 10.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Lieferant, Bestellvorschlag, Bestellung und Wareneingang", async ({ page }, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Ein Lauf genügt – Bestand und Lieferant sind geteilt",
  );
  const article = `${E2E_PURCHASE.title} · ${E2E_PURCHASE.sku}`;

  // Lieferant anlegen
  await page.goto("/einkauf/lieferanten/neu");
  await page.getByLabel("Name").fill(E2E_SUPPLIER);
  await page.getByLabel("E-Mail für Bestellungen").fill("e2e-lieferant@wawisys.test");
  await page.getByLabel("Deine Kundennummer dort").fill("K-4711");
  await page.getByLabel("Lieferzeit in Tagen").fill("5");
  await page.getByRole("button", { name: "Lieferant anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_SUPPLIER })).toBeVisible();

  // Artikel mit EK und Mindestmenge zuordnen
  await page.getByText("Artikel zuordnen").click();
  await page.getByLabel("Artikel", { exact: true }).selectOption({ label: article });
  await page.getByLabel("Artikelnr. beim Lieferanten").fill("RN-500");
  await page.getByLabel("EK netto (€)").fill("4,50");
  await page.getByLabel("Mindestmenge").fill("6");
  await page.getByRole("button", { name: "Zuordnen" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByText("Hauptlieferant", { exact: true })).toBeVisible();

  // Im Lager: Mindestbestand 5, die Einkauf-Karte zeigt den Lieferanten
  await page.getByRole("link", { name: E2E_PURCHASE.title }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lagerjournal" })).toBeVisible();
  const variantUrl = page.url();
  await expect(page.getByRole("heading", { name: "Einkauf" })).toBeVisible();
  await expect(page.getByText(/EK 4,50\s*€ netto/)).toBeVisible();
  await page.getByLabel("Mindestbestand").fill("5");
  await page.getByLabel("Mindestbestand").blur();
  await expect(page.getByText("Gespeichert.")).toBeVisible();

  // Bestellvorschlag: 8 Stück (2 × 5 − 2), daraus ein Entwurf
  await page.goto("/einkauf/vorschlag");
  const group = page.locator("div").filter({
    has: page.getByRole("heading", { name: E2E_SUPPLIER }),
  });
  const quantity = group.last().getByLabel(`Menge ${E2E_PURCHASE.title}`);
  await expect(quantity).toHaveValue("8");
  await group.last().getByRole("button", { name: "Bestellung anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^EK-\d+$/ })).toBeVisible();
  const status = page.locator("main header");
  await expect(status.getByText("Entwurf", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Per E-Mail bestellen" })).toHaveAttribute(
    "href",
    /^mailto:e2e-lieferant@wawisys\.test\?subject=Bestellung%20EK-\d+&body=.*8%20%C3%97%20RN-500/,
  );

  // Bestellen, dann zwei Wareneingänge
  await page.getByRole("button", { name: "Als bestellt markieren" }).click();
  await expect(status.getByText("Bestellt", { exact: true })).toBeVisible();
  const received = page.getByRole("textbox", { name: new RegExp(E2E_PURCHASE.title) });
  await expect(received).toHaveValue("8");
  await received.fill("5");
  await page.getByRole("button", { name: "Wareneingang buchen" }).click();
  await expect(page.getByText("5 Stück eingebucht. Der Rest ist noch offen.")).toBeVisible();
  await expect(status.getByText("Teilweise geliefert", { exact: true })).toBeVisible();
  await expect(received).toHaveValue("3");
  await page.getByRole("button", { name: "Wareneingang buchen" }).click();
  await expect(page.getByText(/vollständig geliefert/)).toBeVisible();
  await expect(status.getByText("Erledigt", { exact: true })).toBeVisible();

  // Lagerjournal: 2 + 5 + 3 = 10, gebucht als Wareneingang zur Bestellung
  await page.goto(variantUrl);
  await expect(page.getByText(/Wareneingang EK-\d+/)).toHaveCount(2);
  await expect(page.getByText("+3", { exact: true })).toBeVisible();
  await expect(page.locator("main span.text-3xl")).toHaveText("10");
});
