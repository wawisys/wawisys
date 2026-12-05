#!/usr/bin/env node
/*
 * Legt in wawisys_last N Testshops „last-0001“… mit je P Artikeln an (eine Variante, Bestand 1000,
 * IBAN für Vorkasse) und dazu „last-heiss“: ein Artikel, Bestand 50, für den Überverkaufstest.
 * Schreibt die Shops samt Varianten-IDs nach .daten/shops.json (für k6). Wiederholbar.
 *
 *   node scripts/lasttest/daten.mjs 1000 20
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  bookStock,
  createDb,
  createTenant,
  eq,
  saveProduct,
  schema,
  withTenant,
} from "../../packages/db/dist/index.js";

const N = Number(process.argv[2] ?? 1000);
const P = Number(process.argv[3] ?? 20);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const owner = createDb("postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_last", {
  max: 2,
});
const db = createDb("postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_last", { max: 8 });

const EMAIL = "last@wawisys.test";
let [user] = await db.select().from(schema.user).where(eq(schema.user.email, EMAIL));
if (!user) {
  user = { id: randomUUID() };
  await db
    .insert(schema.user)
    .values({ id: user.id, name: "Last", email: EMAIL, emailVerified: true });
}

async function shop(slug, products, stock) {
  const [have] = await owner
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, slug));
  if (have) return;
  const tenantId = await createTenant(db, {
    ownerUserId: user.id,
    companyName: `Lasttest ${slug}`,
    slug,
  });
  await withTenant(db, tenantId, async (tx) => {
    await tx.update(schema.companyProfiles).set({
      iban: "DE02120300000000202051",
      street: "Teststraße 1",
      postalCode: "10115",
      city: "Berlin",
      email: EMAIL,
    });
    for (let i = 1; i <= products; i++) {
      const productId = await saveProduct(tx, tenantId, {
        title: `Artikel ${i}`,
        description: "Testartikel für den Lasttest.",
        categoryId: null,
        active: true,
        options: [],
        variants: [
          {
            optionValues: {},
            sku: `${slug}-${i}`,
            ean: null,
            priceGross: 1000 + i * 100,
            taxRate: 19,
          },
        ],
      });
      const [variant] = await tx
        .select({ id: schema.variants.id })
        .from(schema.variants)
        .where(eq(schema.variants.productId, productId));
      await bookStock(tx, tenantId, { variantId: variant.id, quantity: stock, reason: "receipt" });
    }
  });
}

const started = Date.now();
await shop("last-heiss", 1, 50);
const queue = Array.from({ length: N }, (_, i) => `last-${String(i + 1).padStart(4, "0")}`);
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let slug; (slug = queue.shift());) await shop(slug, P, 1000);
  }),
);

const rows = await owner.$client.unsafe(`
  select t.slug as s, (select json_agg(json_build_array(p.slug, v.id) order by p.slug)
    from products p join variants v on v.product_id = p.id where p.tenant_id = t.id) as p
  from tenants t where t.slug like 'last-%' order by t.slug`);
mkdirSync(path.join(HERE, ".daten"), { recursive: true });
writeFileSync(path.join(HERE, ".daten/shops.json"), JSON.stringify([...rows]));
console.log(`${rows.length} Shops bereit (${Math.round((Date.now() - started) / 1000)} s)`);
await db.$client.end();
await owner.$client.end();
