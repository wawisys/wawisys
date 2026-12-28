import { expect, test } from "@playwright/test";
import { E2E_PRICE_PRODUCT } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Abnahme KI Automat Sprint 8 „Preisvorschläge“: Der Testartikel (4,99 €, 50 Stück) bekommt einen
 * Lieferanten mit EK 2,00 €, sein Bestand liegt seit 200 Tagen ohne Verkauf → Vorschlag 4,69 €
 * (−5 %, ,x9) mit Rechnung und 30-Tage-Preis. Übernehmen, Rückgängig, Regel mit Fehler und gültig.
 */

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

const price = () =>
  withOwner(async (sql) => {
    const [row] = await sql<{ price: number }[]>`
      select v.price_gross as price from variants v where v.sku = ${E2E_PRICE_PRODUCT.sku}`;
    return Number(row!.price);
  });

test("Preisvorschlag übernehmen und rückgängig machen", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – der Artikel ist geteilt");
  await withOwner(async (sql) => {
    const [v] = await sql<{ id: string; tenant: string }[]>`
      select id, tenant_id as tenant from variants where sku = ${E2E_PRICE_PRODUCT.sku}`;
    const [supplier] = await sql<{ id: string }[]>`
      insert into suppliers (tenant_id, name, lead_time_days)
      values (${v!.tenant}, 'E2E Preislieferant', 7) returning id`;
    await sql`insert into supplier_items (tenant_id, supplier_id, variant_id, purchase_price, preferred)
      values (${v!.tenant}, ${supplier!.id}, ${v!.id}, 200, true)`;
    await sql`update stock_movements set created_at = now() - interval '200 days'
      where variant_id = ${v!.id}`;
  });

  await page.goto("/automat/preise");
  await expect(page.getByRole("link", { name: "Preise", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const row = page.locator("[data-vorschlag]").filter({ hasText: E2E_PRICE_PRODUCT.title });
  await expect(row).toContainText(/4,99\s*€ → 4,69\s*€/);
  await expect(row).toContainText("60 Tage ohne Verkauf");
  await expect(row.locator("[data-dreissig-tage]")).toContainText(
    /Niedrigster Preis der letzten 30 Tage: 4,99\s*€/,
  );
  await row.getByText("Rechnung").click();
  await expect(row.getByText(/60 Tage ohne Verkauf → senken um 5 %/)).toBeVisible();

  await row.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByText("Preis übernommen.")).toBeVisible();
  expect(await price()).toBe(469);
  const change = page.locator("[data-preisaenderung]").filter({
    hasText: E2E_PRICE_PRODUCT.title,
  });
  await expect(change).toContainText(/4,99\s*€ → 4,69\s*€/);
  // Mindestabstand: kein neuer Vorschlag für den Artikel
  await expect(
    page.locator("[data-vorschlag]").filter({ hasText: E2E_PRICE_PRODUCT.title }),
  ).toHaveCount(0);

  await change.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByText("Alter Preis ist zurück.")).toBeVisible();
  expect(await price()).toBe(499);
  await expect(change).toContainText("rückgängig am");
});

test("Preisregeln: Grenzen werden geprüft", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – die Regel ist geteilt");
  await page.goto("/automat/preise");
  const rules = page.locator("[data-preisregeln]");
  const step = rules.locator("#standard-stepPercent");
  await step.fill("12");
  await rules.getByRole("button", { name: "Speichern" }).first().click();
  await expect(rules.getByText("Änderung je Schritt (%): ganze Zahl von 1 bis 10.")).toBeVisible();
  await rules.locator("#standard-stepPercent").fill("5");
  await rules.getByRole("button", { name: "Speichern" }).first().click();
  await expect(rules.getByText("Regel gespeichert.")).toBeVisible();
});
