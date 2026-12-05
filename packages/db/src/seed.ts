import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "./passwords.js";
import { createDb } from "./client.js";
import { createTenant } from "./queries/tenants.js";
import { account, user } from "./schema/index.js";

/**
 * Demo-Daten für die lokale Entwicklung: ein bestätigtes Konto, ein Tenant, ein Shop.
 * Läuft als App-Rolle (DATABASE_URL), damit auch der Seed durch RLS muss. Mehrfach aufrufbar.
 */
const url = process.env.DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys";

const DEMO = {
  email: "demo@wawisys.test",
  password: "demo-passwort-123",
  companyName: "Demo GmbH",
  slug: "demo",
};

const db = createDb(url, { max: 1 });

try {
  const existing = await db.query.user.findFirst({ where: eq(user.email, DEMO.email) });
  if (existing) {
    console.log(`Seed übersprungen – ${DEMO.email} gibt es schon.`);
  } else {
    const userId = randomUUID();
    await db.insert(user).values({
      id: userId,
      name: "Demo",
      email: DEMO.email,
      emailVerified: true,
    });
    await db.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword(DEMO.password),
    });
    await createTenant(db, { ownerUserId: userId, companyName: DEMO.companyName, slug: DEMO.slug });
    console.log(`Seed angelegt: ${DEMO.email} / ${DEMO.password}, Shop „${DEMO.slug}“.`);
  }
} finally {
  await db.$client.end();
}
