import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import {
  activeConsentSettings,
  consentStats,
  getConsentSettings,
  insertConsentLog,
  listConsentLog,
  purgeConsentLog,
  saveConsentSettings,
} from "./queries/consent.js";
import { installApp, uninstallApp } from "./queries/apps.js";
import { createTenant } from "./queries/tenants.js";
import { consentLog, user } from "./schema/index.js";

/* App „Cookie-Banner“: Einstellungen und Protokoll je Firma, als App-Rolle gegen wawisys_test. */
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
let tenant = "";
let other = "";
let userId = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return {
    id,
    tenant: await createTenant(app, {
      ownerUserId: id,
      companyName: label,
      slug: `${label}-${run}`,
    }),
  };
}

const entry = (tenantId: string, method = "accept") => ({
  tenantId,
  consentId: randomUUID(),
  version: 1,
  method,
  categories: { necessary: true, marketing: method === "accept" },
  ipAnon: "203.0.113.0",
  uaHash: "x",
  path: "/",
});

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  const a = await makeTenant("ca");
  tenant = a.tenant;
  userId = a.id;
  other = (await makeTenant("cb")).tenant;
});

afterAll(async () => {
  await owner.execute(sql`delete from tenants where id in (${tenant}, ${other})`);
  await owner.execute(sql`delete from "user" where email like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("App Cookie-Banner", () => {
  it("Banner im Shop nur, solange die App installiert ist", async () => {
    await withTenant(app, tenant, (tx) =>
      saveConsentSettings(tx, tenant, { enabled: true }, userId),
    );
    expect(await withTenant(app, tenant, (tx) => activeConsentSettings(tx))).toBeNull();
    await withTenant(app, tenant, (tx) =>
      installApp(tx, tenant, { appId: "cookie-banner", permissions: [], userId, role: "owner" }),
    );
    expect(await withTenant(app, tenant, (tx) => activeConsentSettings(tx))).toEqual({
      enabled: true,
    });
    await withTenant(app, tenant, (tx) => uninstallApp(tx, { appId: "cookie-banner", userId }));
    expect(await withTenant(app, tenant, (tx) => activeConsentSettings(tx))).toBeNull();
  });

  it("Protokoll und Einstellungen sind je Firma getrennt", async () => {
    await withTenant(app, tenant, async (tx) => {
      await insertConsentLog(tx, entry(tenant));
      await insertConsentLog(tx, entry(tenant, "reject"));
    });
    await withTenant(app, other, async (tx) => {
      expect(await listConsentLog(tx)).toEqual([]);
      expect(await getConsentSettings(tx)).toBeNull();
    });
    // Fremde tenant_id schreiben scheitert an der Policy
    await expect(
      withTenant(app, other, (tx) => insertConsentLog(tx, entry(tenant))),
    ).rejects.toThrow();
    const stats = await withTenant(app, tenant, (tx) => consentStats(tx));
    expect([stats.total, stats.accept.pct, stats.reject.pct]).toEqual([2, 50, 50]);
  });

  it("Blättern: gleicher Zeitpunkt liefert jeden Eintrag genau einmal", async () => {
    const { tenant: paging } = await makeTenant("cp");
    try {
      const sorted = Array.from({ length: 12 }, () => randomUUID()).sort();
      const createdAt = new Date("2026-12-29T20:00:00.000Z");
      const pages = await withTenant(app, paging, async (tx) => {
        // Gemischt schreiben: weder Tabelle noch Index (vor- oder rückwärts) passen zufällig zur ID
        const mixed = [...sorted.filter((_, i) => i % 2), ...sorted.filter((_, i) => i % 2 === 0)];
        for (const id of mixed)
          await tx.insert(consentLog).values({ ...entry(paging), id, createdAt });
        const ids: string[] = [];
        for (let offset = 0; offset < 12; offset += 5)
          ids.push(...(await listConsentLog(tx, { limit: 5, offset })).map((row) => row.id));
        return ids;
      });
      expect(pages).toEqual(sorted);
    } finally {
      await owner.execute(sql`delete from tenants where id = ${paging}`);
    }
  });

  it("das Protokoll lässt sich nicht ändern oder löschen", async () => {
    await expect(
      withTenant(app, tenant, (tx) => tx.update(consentLog).set({ method: "accept" })),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withTenant(app, tenant, (tx) => tx.delete(consentLog))).rejects.toMatchObject({
      cause: { code: "42501" },
    });
  });

  it("räumt nach der Frist der Firma auf, mindestens 30 Tage", async () => {
    await withTenant(app, tenant, (tx) =>
      saveConsentSettings(tx, tenant, { general: { logRetentionDays: 30 } }, userId),
    );
    await owner.execute(
      sql`update consent_log set created_at = now() - interval '40 days' where tenant_id = ${tenant} and method = 'reject'`,
    );
    await owner.execute(
      sql`insert into consent_log (tenant_id, consent_id, version, method, categories, created_at)
          values (${other}, 'alt', 1, 'accept', '{}', now() - interval '400 days')`,
    );
    expect(await purgeConsentLog(app)).toBeGreaterThanOrEqual(1);
    const left = await withTenant(app, tenant, (tx) => listConsentLog(tx));
    expect(left.map((e) => e.method)).toEqual(["accept"]);
    // Firma B ohne Einstellungen: Standardfrist 3 Jahre – 400 Tage alte Zeile bleibt
    expect(await withTenant(app, other, (tx) => listConsentLog(tx))).toHaveLength(1);
  });
});
