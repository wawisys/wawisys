import { eq } from "drizzle-orm";
import { createDb } from "./client.js";
import { createTenant } from "./queries/tenants.js";
import { isShopSlugTaken, listUserTenants } from "./queries/lookup.js";
import { isValidSlug } from "./slug.js";
import { user } from "./schema/index.js";

/**
 * Legt für ein bestehendes, bestätigtes Konto einen Tenant mit Shop an. Gedacht für unseren
 * Demo-Shop (demo.wawisys.com): `demo` ist reserviert und über die Registrierung nicht zu haben.
 * Andere reservierte Namen (app, mcp, …) bleiben gesperrt – sie gehören eigenen Diensten.
 *
 *   DATABASE_URL=… node dist/create-shop.js <email> <slug> "<Firmenname>"
 *
 * Läuft als App-Rolle, also durch RLS wie jede andere Anlage.
 */
const [email, slug, companyName] = process.argv.slice(2);
if (!email || !slug || !companyName) {
  console.error('Aufruf: node dist/create-shop.js <email> <slug> "<Firmenname>"');
  process.exit(2);
}
// Einzige Ausnahme von den reservierten Namen
const ALLOWED_RESERVED = new Set(["demo"]);
if (!isValidSlug(slug) && !ALLOWED_RESERVED.has(slug)) {
  console.error(`Ungültiger oder reservierter Slug: ${slug}`);
  process.exit(2);
}

const url = process.env.DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys";
const db = createDb(url, { max: 1 });

try {
  const owner = await db.query.user.findFirst({ where: eq(user.email, email.toLowerCase()) });
  if (!owner) throw new Error(`Kein Konto mit ${email} – zuerst registrieren.`);
  if (!owner.emailVerified) throw new Error(`${email} ist noch nicht bestätigt.`);
  if (await isShopSlugTaken(db, slug)) throw new Error(`Der Slug „${slug}“ ist schon vergeben.`);
  const before = (await listUserTenants(db, owner.id)).length;
  const tenantId = await createTenant(db, { ownerUserId: owner.id, companyName, slug });
  console.log(
    `Shop „${slug}“ angelegt (Tenant ${tenantId}), Owner ${email}` +
      (before > 0
        ? ` – das Konto hat jetzt ${before + 1} Firmen, Wechsel unter „Einstellungen“.`
        : "."),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
