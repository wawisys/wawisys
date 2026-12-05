#!/usr/bin/env node
/*
 * Legt Demo-Abos in einem Shop an (Sprint S5, Abnahme) – dasselbe wie der Knopf unter
 * Einstellungen → Abos (createDemoSubscriptions): Abos auf die Artikel mit Abo-Plan, erfundene
 * Kunden (demo-abo-N@example.com), keine Mails. Nur im Entwurf; entfernen über den Knopf.
 *
 *   pnpm --filter @wawisys/db build
 *   DATABASE_URL=postgres://wawisys_app:…@…/wawisys node scripts/demo-abos.mjs demo 50
 */
import {
  createDb,
  createDemoSubscriptions,
  eq,
  findShopBySlug,
  schema,
  withTenant,
} from "../packages/db/dist/index.js";

const slug = process.argv[2];
const count = Number(process.argv[3] ?? 50);
if (!slug) {
  console.error("Aufruf: node scripts/demo-abos.mjs <shop-slug> [anzahl]");
  process.exit(1);
}
const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys",
  { max: 2 },
);

try {
  const shop = await findShopBySlug(db, slug);
  if (!shop) throw new Error(`Shop „${slug}“ nicht gefunden`);
  const created = await withTenant(db, shop.tenantId, async (tx) => {
    const [owner] = await tx
      .select({ userId: schema.memberships.userId })
      .from(schema.memberships)
      .where(eq(schema.memberships.role, "owner"))
      .limit(1);
    return createDemoSubscriptions(tx, shop.tenantId, owner.userId, count);
  });
  console.log(`${created} Demo-Abos in „${slug}“ angelegt.`);
} finally {
  await db.$client.end();
}
