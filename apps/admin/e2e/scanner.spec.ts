import { expect, test } from "@playwright/test";
import { E2E_PRODUCT } from "./constants";
import { withOwner } from "./db";
import {
  acceptNextDialog,
  addTestProductToCart,
  blockForeignHosts,
  buyer,
  checkout,
  openOrder,
  unique,
} from "./helpers";

/*
 * Scanner im Lager und beim Packen. Ein Handscanner tippt den Code und drückt Enter – genau das
 * macht der Test im Feld „Code scannen“. Die Kamera nutzt denselben Weg ab dem erkannten Code.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Wareneingang und Inventur per Scanner", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – der Bestand ist geteilt");
  const run = `${Date.now()}`;
  const sku = `E2E-SCAN-${run}`;
  const ean = `4${run.slice(-12).padStart(12, "0")}`;
  const { tenant, productId } = await withOwner(async (sql) => {
    const [shop] = await sql<{ tenant_id: string }[]>`
      select tenant_id from shops where slug = 'demo'`;
    const [p] = await sql<{ id: string }[]>`
      insert into products (tenant_id, title, slug, active)
      values (${shop!.tenant_id}, 'E2E Scanartikel', ${`e2e-scan-${run}`}, false)
      returning id`;
    await sql`insert into variants (tenant_id, product_id, sku, ean, price_gross, tax_rate)
      values (${shop!.tenant_id}, ${p!.id}, ${sku}, ${ean}, 990, 19)`;
    return { tenant: shop!.tenant_id, productId: p!.id };
  });
  const onHand = () =>
    withOwner(async (sql) => {
      const [row] = await sql<{ n: number }[]>`
        select coalesce(sum(l.on_hand), 0)::int as n from stock_levels l
        join variants v on v.id = l.variant_id where v.sku = ${sku}`;
      return row!.n;
    });
  const code = page.getByLabel("Code scannen");
  const ready = page.locator('[data-scanner="bereit"]');
  try {
    // Wareneingang ohne Bestellung: zweimal die EAN, einmal die SKU klein geschrieben
    await page.goto("/lager");
    await page.getByRole("link", { name: "Wareneingang scannen" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Wareneingang scannen" }),
    ).toBeVisible();
    await expect(ready).toBeVisible();
    for (const value of [ean, ean, sku.toLowerCase()]) {
      await code.fill(value);
      await code.press("Enter");
      await expect(code).toHaveValue("");
    }
    await expect(page.getByLabel(`Menge ${sku}`)).toHaveValue("3");
    await code.fill("GIBT-ES-NICHT-4711");
    await code.press("Enter");
    await expect(page.locator("[data-scan-feedback]")).toContainText("GIBT-ES-NICHT-4711");
    await page.getByRole("button", { name: `${sku} eins weniger` }).click();
    await page.getByRole("button", { name: "2 Stück einbuchen" }).click();
    await expect(page.getByText("2 Stück in 1 Positionen eingebucht.")).toBeVisible();
    await expect.poll(onHand).toBe(2);

    // Inventur: gezählt 5 statt 2 → eine Korrektur um +3
    await page.goto("/lager/inventur");
    await expect(ready).toBeVisible();
    await code.fill(sku);
    await code.press("Enter");
    const count = page.getByLabel(`Menge ${sku}`);
    await expect(count).toHaveValue("1");
    await count.fill("5");
    await page.getByRole("button", { name: "Gezählte Mengen übernehmen" }).click();
    await expect(page.getByText("1 Artikel korrigiert, der Rest stimmte.")).toBeVisible();
    await expect.poll(onHand).toBe(5);
  } finally {
    await withOwner(async (sql) => {
      const ids = sql`select id from variants where product_id = ${productId}`;
      await sql`delete from stock_movements where tenant_id = ${tenant} and variant_id in (${ids})`;
      await sql`delete from stock_levels where tenant_id = ${tenant} and variant_id in (${ids})`;
      await sql`delete from variants where product_id = ${productId}`;
      await sql`delete from products where id = ${productId}`;
    });
  }
});

test("Packen mit Scanner prüft die Artikel der Bestellung", async ({ page }, info) => {
  const who = buyer(unique(info));
  const cart = await addTestProductToCart(page);
  await cart.getByRole("button", { name: `${E2E_PRODUCT.title}: eins mehr` }).click();
  await cart.getByRole("link", { name: "Zur Kasse" }).click();
  const number = await checkout(page, who);

  await openOrder(page, number);
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Zahlung eingegangen" }).click();
  await page.getByRole("button", { name: "Packen mit Scanner" }).click();
  const code = page.getByLabel("Code scannen");
  const feedback = page.locator("[data-scan-feedback]");
  const line = page.locator(`[data-pack-line="${E2E_PRODUCT.sku}"]`);

  await code.fill("FALSCHER-ARTIKEL");
  await code.press("Enter");
  await expect(feedback).toContainText("Gehört nicht zu dieser Bestellung: FALSCHER-ARTIKEL");
  await code.fill(E2E_PRODUCT.sku);
  await code.press("Enter");
  await expect(line).toContainText("1 / 2");
  // Ohne Barcode am Artikel: von Hand zählen
  await page.getByRole("button", { name: `${E2E_PRODUCT.sku} von Hand zählen` }).click();
  await expect(line).toContainText("2 / 2");
  await expect(page.getByText("Alles im Paket – 2 Stück. Jetzt versenden.")).toBeVisible();
  await code.fill(E2E_PRODUCT.sku);
  await code.press("Enter");
  await expect(feedback).toContainText("Zu viele");

  // Aufräumen
  acceptNextDialog(page);
  await page.getByRole("button", { name: "Bestellung stornieren" }).click();
  await expect(page.locator("main header")).toContainText("Storniert");
});
