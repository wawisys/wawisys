import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateApiKey } from "./api-keys.js";
import { createDb, withTenant } from "./client.js";
import {
  findApiKeyByHash,
  findShopByHostname,
  findShopBySlug,
  isShopSlugTaken,
  listShopSlugs,
  listUserTenants,
} from "./queries/lookup.js";
import { createTenant } from "./queries/tenants.js";
import {
  apiKeys,
  companyProfiles,
  domains,
  memberships,
  shops,
  tenants,
  user,
} from "./schema/index.js";

/*
 * RLS-Isolation zweier Tenants. Läuft gegen die Testdatenbank wawisys_test:
 * Migration als Besitzer, alle Abfragen danach als App-Rolle – genau wie im Betrieb.
 */
const OWNER_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test";
const APP_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test";

const owner = createDb(OWNER_URL, { max: 1 });
const app = createDb(APP_URL, { max: 4 });

const run = randomUUID().slice(0, 8);
let tenantA = "";
let tenantB = "";
let userA = "";
let userB = "";
let shopB = "";

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return id;
}

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });

  userA = await createUser("a");
  userB = await createUser("b");
  tenantA = await createTenant(app, {
    ownerUserId: userA,
    companyName: "A GmbH",
    slug: `a-${run}`,
  });
  tenantB = await createTenant(app, {
    ownerUserId: userB,
    companyName: "B GmbH",
    slug: `b-${run}`,
  });

  await withTenant(app, tenantB, async (tx) => {
    const [shop] = await tx.select({ id: shops.id }).from(shops);
    shopB = shop!.id;
    await tx.insert(domains).values({
      tenantId: tenantB,
      shopId: shopB,
      hostname: `shop-${run}.example.com`,
      verifyToken: "token",
      dnsStatus: "verified",
    });
    const key = generateApiKey();
    await tx.insert(apiKeys).values({
      tenantId: tenantB,
      name: "B-Schlüssel",
      prefix: key.prefix,
      hash: key.hash,
      scopes: ["products:read"],
      createdBy: userB,
    });
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.id} in (${userA}, ${userB})`);
  await owner.$client.end();
  await app.$client.end();
});

const TENANT_TABLES = { tenants, memberships, companyProfiles, shops, domains, apiKeys } as const;

describe("RLS", () => {
  it("die App-Rolle besitzt keine Tabellen und darf RLS nicht umgehen", async () => {
    const [role] = await app.execute<{ rolbypassrls: boolean; rolsuper: boolean }>(
      sql`select rolbypassrls, rolsuper from pg_roles where rolname = current_user`,
    );
    expect(role).toEqual({ rolbypassrls: false, rolsuper: false });
    const owned = await app.execute(
      sql`select tablename from pg_tables where schemaname = 'public' and tableowner = current_user`,
    );
    expect(owned).toHaveLength(0);
  });

  it("jede Tabelle mit tenant_id hat RLS aktiv", async () => {
    const rows = await owner.execute<{ table_name: string; rls: boolean }>(sql`
      select c.table_name, cls.relrowsecurity as rls
      from information_schema.columns c
      join pg_class cls on cls.relname = c.table_name and cls.relkind = 'r'
      where c.table_schema = 'public' and c.column_name = 'tenant_id'
    `);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => !r.rls).map((r) => r.table_name)).toEqual([]);
  });

  it("… und jede hat eine Policy, die genau auf den eigenen Tenant filtert", async () => {
    // RLS an ohne Policy hieße „alles gesperrt“ – eine zu weite Policy aber „alles offen“.
    // Darum: mindestens eine Policy, und jede filtert USING/WITH CHECK auf app_tenant_id().
    const rows = await owner.execute<{
      table_name: string;
      policies: number;
      loose: string[] | null;
    }>(sql`
      select c.table_name,
             count(p.policyname)::int as policies,
             array_agg(p.policyname) filter (
               where p.permissive <> 'PERMISSIVE'
                  or p.qual is distinct from '(tenant_id = app_tenant_id())'
                  or (p.with_check is not null
                      and p.with_check <> '(tenant_id = app_tenant_id())')
             ) as loose
      from information_schema.columns c
      join pg_class cls on cls.relname = c.table_name and cls.relkind = 'r'
      left join pg_policies p on p.schemaname = 'public' and p.tablename = c.table_name
      where c.table_schema = 'public' and c.column_name = 'tenant_id'
      group by c.table_name
    `);
    expect(rows.filter((r) => r.policies === 0).map((r) => r.table_name)).toEqual([]);
    expect(rows.filter((r) => r.loose).map((r) => `${r.table_name}: ${r.loose}`)).toEqual([]);
  });

  it("ohne Tenant-Kontext ist jede fachliche Tabelle leer", async () => {
    for (const table of Object.values(TENANT_TABLES)) {
      expect(await app.select().from(table)).toHaveLength(0);
    }
  });

  it("Tenant A sieht nur eigene Zeilen, nie die von B", async () => {
    await withTenant(app, tenantA, async (tx) => {
      expect((await tx.select().from(tenants)).map((t) => t.id)).toEqual([tenantA]);
      expect((await tx.select().from(memberships)).map((m) => m.userId)).toEqual([userA]);
      expect(await tx.select().from(companyProfiles)).toHaveLength(1);
      expect((await tx.select().from(shops)).every((s) => s.tenantId === tenantA)).toBe(true);
      expect(await tx.select().from(domains)).toHaveLength(0);
      expect(await tx.select().from(apiKeys)).toHaveLength(0);
      // Auch gezielt per ID nicht
      expect(await tx.select().from(shops).where(eq(shops.id, shopB))).toHaveLength(0);
    });
  });

  it("Tenant A kann B weder ändern noch löschen", async () => {
    await withTenant(app, tenantA, async (tx) => {
      const updated = await tx
        .update(shops)
        .set({ name: "gekapert" })
        .where(eq(shops.id, shopB))
        .returning();
      expect(updated).toHaveLength(0);
      const deleted = await tx.delete(apiKeys).where(eq(apiKeys.tenantId, tenantB)).returning();
      expect(deleted).toHaveLength(0);
    });
    await withTenant(app, tenantB, async (tx) => {
      const [shop] = await tx.select().from(shops);
      expect(shop?.name).toBe("B GmbH");
      expect(await tx.select().from(apiKeys)).toHaveLength(1);
    });
  });

  it("Tenant A kann keine Zeilen mit fremder tenant_id anlegen", async () => {
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.insert(memberships).values({ tenantId: tenantB, userId: userA, role: "owner" }),
      ),
    ).rejects.toThrow();
    // Eigene tenant_id, aber fremder Shop: der Trigger verhindert die Verknüpfung
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.insert(domains).values({
          tenantId: tenantA,
          shopId: shopB,
          hostname: `fremd-${run}.example.com`,
          verifyToken: "x",
        }),
      ),
    ).rejects.toThrow();
  });

  it("der Kontext endet mit der Transaktion", async () => {
    await withTenant(app, tenantA, async () => {});
    const [row] = await app.execute<{ value: string | null }>(
      sql`select current_setting('app.tenant_id', true) as value`,
    );
    expect(row?.value ?? "").toBe("");
  });
});

describe("Abfragen über Tenant-Grenzen", () => {
  it("listUserTenants liefert nur die eigenen Mitgliedschaften", async () => {
    const list = await listUserTenants(app, userA);
    expect(list).toEqual([
      { tenantId: tenantA, name: "A GmbH", slug: `a-${run}`, role: "owner", blocked: false },
    ]);
  });

  it("Shops werden per Slug und per verifizierter Domain gefunden", async () => {
    expect((await findShopBySlug(app, `b-${run}`))?.tenantId).toBe(tenantB);
    expect((await findShopByHostname(app, `SHOP-${run}.example.com`))?.shopId).toBe(shopB);
    expect(await findShopBySlug(app, `gibt-es-nicht-${run}`)).toBeNull();
  });

  it("nicht verifizierte Domains liefern keinen Shop", async () => {
    await withTenant(app, tenantB, (tx) =>
      tx.insert(domains).values({
        tenantId: tenantB,
        shopId: shopB,
        hostname: `pending-${run}.example.com`,
        verifyToken: "y",
      }),
    );
    expect(await findShopByHostname(app, `pending-${run}.example.com`)).toBeNull();
  });

  it("listShopSlugs liefert die Slugs aller Tenants", async () => {
    const slugs = await listShopSlugs(app);
    expect(slugs).toEqual(expect.arrayContaining([`a-${run}`, `b-${run}`]));
  });

  it("Slug-Prüfung und API-Schlüssel funktionieren ohne Tenant-Kontext", async () => {
    expect(await isShopSlugTaken(app, `a-${run}`)).toBe(true);
    expect(await isShopSlugTaken(app, `frei-${run}`)).toBe(false);
    const [key] = await owner.select().from(apiKeys).where(eq(apiKeys.tenantId, tenantB));
    expect(await findApiKeyByHash(app, key!.hash)).toEqual({
      id: key!.id,
      tenantId: tenantB,
      scopes: ["products:read"],
    });
    expect(await findApiKeyByHash(app, "0".repeat(64))).toBeNull();
  });
});
