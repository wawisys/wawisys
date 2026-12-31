import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { CONTACT_MAIL, enqueueContactMail } from "./queries/contact.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, tenants, user } from "./schema/index.js";

/* Kontaktformular (Sprint W9) gegen wawisys_test, als App-Rolle. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 2 },
);
const run = randomUUID().slice(0, 8);
let tenant = "";
let other = "";

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "kf", email: `kf-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Kontakt GmbH",
    slug: `kf-${run}`,
  });
  other = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Andere GmbH",
    slug: `kf2-${run}`,
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Kontaktformular", () => {
  it("reiht genau eine Mail ein, bereinigt und nur für die eigene Firma sichtbar", async () => {
    await withTenant(app, tenant, (tx) =>
      enqueueContactMail(tx, tenant, {
        name: " Erika\r\nBcc: x@example.com ",
        email: " Erika@Example.com ",
        topic: `Modell\n${"x".repeat(200)}`,
        message: "  Erste Zeile\nzweite Zeile  ",
        page: "https://fremd.example/",
      }),
    );
    const own = await withTenant(app, tenant, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, "mail")),
    );
    expect(own).toHaveLength(1);
    expect(own[0]!.status).toBe("queued");
    const payload = own[0]!.payload as { template: string; contact: Record<string, string> };
    expect(payload.template).toBe(CONTACT_MAIL);
    expect(payload.contact).toMatchObject({
      name: "Erika Bcc: x@example.com",
      email: "erika@example.com",
      message: "Erste Zeile\nzweite Zeile",
      page: "/",
    });
    expect(payload.contact.topic).toMatch(/^Modell x+$/);
    expect(payload.contact.topic!.length).toBe(80);
    const foreign = await withTenant(app, other, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, "mail")),
    );
    expect(foreign).toHaveLength(0);
  });
});
