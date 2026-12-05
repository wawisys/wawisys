import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getMigrationPlan, resetMigrationPlan, saveMigrationPlan } from "./queries/imports.js";
import { createTenant } from "./queries/tenants.js";
import { tenants, user } from "./schema/index.js";

/* Stand des Umzugs-Assistenten (U4) */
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

describe("Umzugs-Assistent", () => {
  it("speichert Teilschritte, behält den Rest und beginnt neu", async () => {
    const a = await tenant("umzug-a");
    const b = await tenant("umzug-b");
    expect(await withTenant(app, a, (tx) => getMigrationPlan(tx))).toBeNull();

    await withTenant(app, a, (tx) => saveMigrationPlan(tx, a, { provider: "shopify" }));
    const confirmed = new Date("2026-11-02T10:00:00Z");
    await withTenant(app, a, (tx) =>
      saveMigrationPlan(tx, a, { designChoice: "template", previewConfirmedAt: confirmed }),
    );
    const plan = await withTenant(app, a, (tx) => getMigrationPlan(tx));
    expect(plan).toMatchObject({
      provider: "shopify",
      designChoice: "template",
      contentSkipped: false,
      previewConfirmedAt: confirmed,
    });

    // Firma B sieht den Stand von A nicht und hat ihren eigenen
    expect(await withTenant(app, b, (tx) => getMigrationPlan(tx))).toBeNull();
    await withTenant(app, b, (tx) => saveMigrationPlan(tx, b, { provider: "billbee" }));
    await withTenant(app, b, (tx) => resetMigrationPlan(tx));
    expect(await withTenant(app, b, (tx) => getMigrationPlan(tx))).toBeNull();
    expect((await withTenant(app, a, (tx) => getMigrationPlan(tx)))?.provider).toBe("shopify");
  });

  it("lehnt unbekannte Design-Entscheidungen ab", async () => {
    const a = await tenant("umzug-c");
    await expect(
      withTenant(app, a, (tx) =>
        saveMigrationPlan(tx, a, { designChoice: "fremd" as unknown as "own" }),
      ),
    ).rejects.toThrow();
  });
});
