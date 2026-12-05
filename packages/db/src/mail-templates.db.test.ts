import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  getMailTemplate,
  listMailTemplates,
  resetMailTemplate,
  saveMailTemplate,
} from "./queries/mail-templates.js";
import { createTenant } from "./queries/tenants.js";
import { tenants, user } from "./schema/index.js";

/* Mailvorlagen (S9, Schritt 2) */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 4 },
);
const run = randomUUID().slice(0, 8);
const created: string[] = [];

async function tenant(label: string) {
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const id = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(id);
  return id;
}

beforeAll(async () => {
  await runMigrations(owner);
});

afterAll(async () => {
  if (created.length > 0)
    await owner.delete(tenants).where(
      sql`${tenants.id} in (${sql.join(
        created.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

const empty = { subject: "", heading: "", intro: "", outro: "" };

describe("Mailvorlagen", () => {
  it("speichern, ändern, leer = Standard, zurücksetzen; je Firma", async () => {
    const a = await tenant("mail-a");
    const b = await tenant("mail-b");
    const key = "subscription_reminder" as const;
    expect(await withTenant(app, a, (tx) => getMailTemplate(tx, key))).toBeNull();

    await withTenant(app, a, (tx) =>
      saveMailTemplate(tx, a, key, { ...empty, subject: "Hallo {kunde}" }),
    );
    await withTenant(app, a, (tx) =>
      saveMailTemplate(tx, a, key, { ...empty, subject: "Hallo {kunde}", outro: "Grüße" }),
    );
    expect(await withTenant(app, a, (tx) => getMailTemplate(tx, key))).toMatchObject({
      subject: "Hallo {kunde}",
      outro: "Grüße",
    });
    // Firma B sieht nichts
    expect(await withTenant(app, b, (tx) => listMailTemplates(tx))).toEqual([]);

    // Alles leer gespeichert = wieder Standard
    await withTenant(app, a, (tx) => saveMailTemplate(tx, a, key, empty));
    expect(await withTenant(app, a, (tx) => getMailTemplate(tx, key))).toBeNull();

    await withTenant(app, a, (tx) => saveMailTemplate(tx, a, key, { ...empty, intro: "Hi" }));
    await withTenant(app, a, (tx) => resetMailTemplate(tx, key));
    expect(await withTenant(app, a, (tx) => listMailTemplates(tx))).toEqual([]);
  });
});
