import { expect, test } from "@playwright/test";
import { SHOP } from "./constants";
import { withOwner } from "./db";
import { blockForeignHosts } from "./helpers";

/*
 * Restbestand im KI Automat: Haken und Rabatt am Artikel speichern; im Shop steht nach der Senkung
 * der Grund mit dem Tiefstpreis der 30 Tage davor. Danach alles wie vorher.
 */

test.beforeEach(async ({ context }) => {
  await blockForeignHosts(context);
});

test("Restbestand: Haken am Artikel, Hinweis mit Tiefstpreis im Shop", async ({
  page,
  isMobile,
}) => {
  const [product] = await withOwner(
    (sql) => sql<{ id: string; slug: string; variant: string; price: number }[]>`
      select p.id, p.slug, v.id as variant, v.price_gross as price from products p
      join shops s on s.tenant_id = p.tenant_id and s.slug = 'demo'
      join lateral (select id, price_gross from variants where product_id = p.id
        order by position, id limit 1) v on true
      where p.active and not p.members_only and not p.is_set
        and (select count(*) from variants where product_id = p.id) = 1
      order by p.title offset ${isMobile ? 5 : 4} limit 1`,
  );
  const reset = () =>
    withOwner(async (sql) => {
      await sql`update products set remnant = false, remnant_percent = 30, remnant_reduced_at = null where id = ${product!.id}`;
      await sql`update variants set price_gross = ${product!.price} where id = ${product!.variant}`;
    });
  await reset();
  try {
    await page.goto(`/artikel/${product!.id}`);
    const form = page.locator("[data-restbestand]");
    await expect(form.getByText("Restbestand für KI Automat")).toBeVisible();
    await expect(form.getByLabel("Rabatt in %")).toHaveValue("30");
    await expect(form.getByLabel("Nie als Restposten")).not.toBeChecked();
    await form.getByLabel("Restbestand für KI Automat").check();
    await form.getByLabel("Rabatt in %").fill("25");
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form.getByText(/Gespeichert – der KI Automat nimmt den Artikel/)).toBeVisible();
    const [saved] = await withOwner(
      (sql) => sql<{ remnant: boolean; remnant_percent: number }[]>`
        select remnant, remnant_percent from products where id = ${product!.id}`,
    );
    expect(saved).toEqual({ remnant: true, remnant_percent: 25 });

    // Wie nach dem Livegang: Preis gesenkt (den Verlauf schreibt der Trigger)
    // Wie applyRemnant: −25 % vom niedrigsten Preis der letzten 30 Tage
    const [row] = await withOwner(
      (sql) => sql<{ lowest: number }[]>`
        select least(${product!.price}::int, coalesce(min(price_gross), ${product!.price}::int))::int as lowest
        from price_history where variant_id = ${product!.variant}
          and valid_from >= now() - interval '30 days'`,
    );
    const reduced = Math.floor((row!.lowest * 75) / 100);
    await withOwner(async (sql) => {
      // Wie in applyRemnant: Zeitpunkt der Senkung vor dem neuen Eintrag im Preisverlauf
      await sql`update products set remnant_reduced_at = now() where id = ${product!.id}`;
      await sql`update variants set price_gross = ${reduced} where id = ${product!.variant}`;
    });
    await page.goto(`${SHOP}/produkt/${product!.slug}`);
    await expect(page.locator("[data-restposten]")).toHaveText(
      /^Restposten: \d+ % günstiger als der niedrigste Preis der letzten 30 Tage \(.+\)$/,
    );
  } finally {
    await reset();
  }
});

/*
 * Sprint M15: Der Automat findet Ladenhüter selbst. Ein Artikel, der seit 200 Tagen im Lager liegt
 * und nie verkauft wurde, steht unter „Restposten“ mit Grund; „Nie als Restposten“ nimmt ihn
 * heraus, „Wieder zulassen“ bringt ihn zurück.
 */
test("Restposten: Ladenhüter mit Grund, „Nie als Restposten“ und Einstellungen", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Ein Lauf genügt – die Artikel sind geteilt");
  const run = `${Date.now()}`;
  const title = `E2E Ladenhüter ${run}`;
  const { tenant, productId } = await withOwner(async (sql) => {
    const [shop] = await sql<{ tenant_id: string }[]>`
      select tenant_id from shops where slug = 'demo'`;
    const t = shop!.tenant_id;
    const [p] = await sql<{ id: string }[]>`
      insert into products (tenant_id, title, slug, active)
      values (${t}, ${title}, ${`e2e-ladenhueter-${run}`}, true) returning id`;
    const [v] = await sql<{ id: string }[]>`
      insert into variants (tenant_id, product_id, sku, price_gross, tax_rate)
      values (${t}, ${p!.id}, ${`E2E-LH-${run}`}, 99900, 19) returning id`;
    await sql`insert into product_images (tenant_id, product_id, base_path, widths, width, height)
      values (${t}, ${p!.id}, ${`e2e/ladenhueter-${run}`}, ${[320]}, 320, 320)`;
    const [w] = await sql<{ id: string }[]>`
      select id from warehouses where tenant_id = ${t} order by is_default desc limit 1`;
    await sql`insert into stock_movements (tenant_id, variant_id, warehouse_id, quantity, reason, created_at)
      values (${t}, ${v!.id}, ${w!.id}, 40, 'receipt', now() - interval '200 days')`;
    return { tenant: t, productId: p!.id };
  });
  try {
    await page.goto("/automat");
    await page.getByRole("link", { name: "Restposten", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mögliche Restposten" })).toBeVisible();
    const entry = page.locator(`[data-restposten="${title}"]`);
    await expect(entry).toContainText("seit 200 Tagen im Lager, noch nie verkauft");
    await expect(entry).toContainText("40 Stück");

    await entry.getByRole("button", { name: "Nie als Restposten" }).click();
    await expect(entry).toHaveCount(0);
    const never = page.locator("section, div").filter({
      has: page.getByRole("heading", { name: "Nie als Restposten" }),
    });
    const row = never.last().getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    // Am Artikel steht der Haken auch
    await page.goto(`/artikel/${productId}`);
    await expect(page.locator("[data-restbestand]").getByLabel("Nie als Restposten")).toBeChecked();

    await page.goto("/automat/restposten");
    await page
      .getByRole("listitem")
      .filter({ hasText: title })
      .getByRole("button", { name: "Wieder zulassen" })
      .click();
    await expect(page.locator(`[data-restposten="${title}"]`)).toBeVisible();

    // Einstellungen: Vorgaben 90 Tage, 6 Monate, 30 %
    await page.goto("/automat/einstellungen");
    const settings = page.locator("[data-restposten]");
    await expect(settings.getByLabel("Ladenhüter selbst finden")).toBeChecked();
    await expect(settings.getByLabel("Ohne Verkauf seit (Tagen)")).toHaveValue("90");
    await expect(settings.getByLabel("Oder Bestand reicht länger als (Monate)")).toHaveValue("6");
    await expect(settings.getByLabel("Rabatt für Ladenhüter (%)")).toHaveValue("30");
  } finally {
    await withOwner(async (sql) => {
      const ids = sql`select id from variants where product_id = ${productId}`;
      await sql`delete from stock_movements where tenant_id = ${tenant} and variant_id in (${ids})`;
      await sql`delete from stock_levels where tenant_id = ${tenant} and variant_id in (${ids})`;
      await sql`delete from product_images where product_id = ${productId}`;
      await sql`delete from variants where product_id = ${productId}`;
      await sql`delete from products where id = ${productId}`;
    });
  }
});
