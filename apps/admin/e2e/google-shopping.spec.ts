import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * App „Google Shopping“: im Katalog installieren, Feed-Seite mit Prüfung und Vorschau, Feed im
 * Shop als XML (nur im eröffneten Shop). Danach wieder entfernt.
 */

const uninstall = () =>
  withOwner(
    (sql) => sql`update app_installations set uninstalled_at = now()
      where app_id = 'google-shopping' and uninstalled_at is null
        and tenant_id = (select tenant_id from shops where slug = 'demo')`,
  );

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Google Shopping: installieren, Feed prüfen, XML im Shop", async ({ page, isMobile }) => {
  test.skip(isMobile, "Gilt für den ganzen Shop – einmal reicht");
  await uninstall();
  try {
    // Ohne App kein Feed
    expect((await page.request.get(`${SHOP}/google-shopping.xml`)).status()).toBe(404);

    await page.goto("/apps/google-shopping");
    await page.getByRole("button", { name: "Installieren" }).first().click();
    await page.getByRole("button", { name: "Erlauben und installieren" }).click();
    await page.getByRole("link", { name: "Öffnen" }).first().click();
    await expect(page).toHaveURL(/\/einstellungen\/google-shopping$/);

    const box = page.locator("[data-google-feed]");
    await expect(box.getByLabel("Feed-URL")).toHaveValue(/\/google-shopping\.xml$/);
    const count = Number(await box.locator("dt:text('Einträge im Feed') + dd").textContent());
    expect(count).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { name: "Vorschau (erste 15 Einträge)" })).toBeVisible();

    const [shop] = await withOwner(
      (sql) => sql<{ status: string }[]>`select status from shops where slug = 'demo'`,
    );
    const res = await page.request.get(`${SHOP}/google-shopping.xml`);
    if (shop!.status === "live") {
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("application/xml");
      const xml = await res.text();
      expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
      expect(xml.match(/<item>/g)?.length).toBe(count);
    } else {
      // Vor der Eröffnung antwortet die Adresse nicht
      expect(res.status()).toBe(404);
    }
  } finally {
    await uninstall();
  }
});

test("Link aus dem Feed wählt die Variante vor", async ({ page }) => {
  // Eine spätere Variante (nicht die vorgewählte erste), deren Werte es nur einmal gibt
  const [v] = await withOwner(
    (sql) => sql<{ slug: string; sku: string; option_values: Record<string, string> }[]>`
      select p.slug, v.sku, v.option_values
      from variants v join products p on p.id = v.product_id
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      where p.active and v.position > 0 and v.option_values <> '{}'::jsonb
        and (select count(*) from variants w where w.product_id = p.id) > 1
      order by p.created_at, v.position desc limit 1`,
  );
  test.skip(!v, "Demo-Shop ohne Artikel mit Varianten");
  await page.goto(`${SHOP}/produkt/${v!.slug}?variante=${encodeURIComponent(v!.sku)}`);
  for (const [name, value] of Object.entries(v!.option_values)) {
    await expect(
      page
        .getByRole("group", { name: `${name}: ${value}` })
        .getByRole("button", { name: value, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  }
});
