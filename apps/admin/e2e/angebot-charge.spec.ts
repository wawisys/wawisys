import { expect, test } from "@playwright/test";
import { E2E_OFFER_BATCHES, E2E_OFFER_PRODUCT as PRODUCT, SHOP } from "./constants";
import { withOwner } from "./db";
import { acceptNextDialog, blockForeignHosts } from "./helpers";

/*
 * Abnahme KI Automat Sprint 2 – Angebot je Charge: an der Charge mit kurzem MHD ein Angebot
 * starten (Vorgabe 20 / 30 / 50 %). Der Shop zeigt beide Waren, der Link mit ?angebot=1 wählt
 * das Angebot vor, der Warenkorb nennt den Grund. Wird es beendet, sperrt der Korb die Position,
 * bis sie zum normalen Preis übernommen wird.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Angebot je Charge: starten, kaufen, beenden", async ({ page }) => {
  const [batch] = await withOwner(
    (sql) => sql<{ id: string }[]>`select id from stock_batches
      where number = ${E2E_OFFER_BATCHES[0].number} order by created_at desc limit 1`,
  );
  await page.goto(`/lager/chargen/${batch!.id}`);
  await expect(page.getByRole("heading", { name: "Angebot für diese Charge" })).toBeVisible();
  // Vorschau rechnet die Preise der Stufen
  await expect(page.getByText(/2,79\s€ statt 3,49\s€/)).toBeVisible();
  await expect(page.getByText(/^Letzter Verkaufstag/)).toBeVisible();
  // Ungültige Stufe wird abgelehnt
  await page.getByLabel("Stufe 1: Rabatt %").fill("95");
  await page.getByRole("button", { name: "Angebot starten" }).click();
  await expect(page.getByText("Höchstens 90 %")).toBeVisible();
  await page.getByLabel("Stufe 1: Rabatt %").fill("20");
  await page.getByRole("button", { name: "Angebot starten" }).click();
  // Die Seite zeigt gleich das laufende Angebot
  await expect(page.getByText(/^Läuft bis/)).toBeVisible();
  await expect(page.getByText(/2,79\s€ statt 3,49\s€ – 20 % günstiger/)).toBeVisible();

  // Shop: Link aus dem Newsletter wählt das Angebot vor, mit Grund und Preis
  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}?angebot=1`);
  await expect(page.getByRole("radio", { name: /Angebot −20 %/ })).toBeChecked();
  await expect(page.getByText(/^20 % günstiger, weil das MHD am/)).toBeVisible();
  await expect(page.getByText("noch 5 Stück", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "In den Warenkorb" }).click();
  const cart = page.getByRole("dialog", { name: "Warenkorb" });
  await expect(cart.getByText(/^20 % günstiger, weil das MHD am/)).toBeVisible();
  await expect(cart.getByText("2,79 €", { exact: false }).first()).toBeVisible();

  // Ohne ?angebot=1 ist die normale Ware gewählt
  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
  await expect(page.getByRole("radio", { name: /Normale Ware/ })).toBeChecked();

  // Verwaltung beendet das Angebot – der Korb sperrt die Position
  await page.goto(`/lager/chargen/${batch!.id}`);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Angebot beenden" }).click();
  await expect(page.getByText(/Frühere Angebote:.*beendet/)).toBeVisible();

  await page.goto(`${SHOP}/produkt/${PRODUCT.slug}`);
  await expect(page.getByRole("radio", { name: /Angebot/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Warenkorb/ }).click();
  await expect(cart.getByText(/Das Angebot ist beendet/)).toBeVisible();
  await cart.getByRole("button", { name: "Zum normalen Preis nehmen" }).click();
  await expect(cart.getByText(/Das Angebot ist beendet/)).toHaveCount(0);
  await expect(cart.getByText("3,49 €", { exact: false }).first()).toBeVisible();
});
