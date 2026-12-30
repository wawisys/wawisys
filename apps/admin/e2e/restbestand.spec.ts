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
