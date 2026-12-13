import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateApiKey } from "./api-keys.js";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { findApiKeyByHash, findShopBySlug, listUserTenants } from "./queries/lookup.js";
import {
  blockTenant,
  blockUser,
  isShopBlocked,
  operatorDeleteTenant,
  operatorDeleteUser,
  operatorLog,
  operatorStats,
  operatorTenants,
  operatorUsers,
  ownTenantBlock,
  setTenantPlan,
  unblockTenant,
  unblockUser,
  userBlockReason,
} from "./queries/operator.js";
import { subscriptionDueTenants } from "./queries/subscription-renewals.js";
import { createTenant } from "./queries/tenants.js";
import {
  apiKeys,
  memberships,
  operatorLog as operatorLogTable,
  session,
  tenantBlocks,
  tenants,
  user,
  userBlocks,
} from "./schema/index.js";

/* Betreiber-Bereich (Sprint B): Übersicht, Sperren, Löschen – nur über die Definer-Funktionen. */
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
const operator = `op-${run}`;
const merchant = `mer-${run}`;
const staff = `staff-${run}`;
let tenant = "";
let second = "";

beforeAll(async () => {
  await runMigrations(owner);
  await app.insert(user).values([
    { id: operator, name: "Betreiber", email: `op-${run}@wawisys.test` },
    { id: merchant, name: "Händlerin", email: `mer-${run}@wawisys.test` },
    { id: staff, name: "Lager", email: `staff-${run}@wawisys.test` },
  ]);
  tenant = await createTenant(app, {
    ownerUserId: merchant,
    companyName: `Bergkern ${run}`,
    slug: `berg-${run}`,
  });
  second = await createTenant(app, {
    ownerUserId: merchant,
    companyName: `Zweit ${run}`,
    slug: `zweit-${run}`,
  });
  await withTenant(app, tenant, (tx) =>
    tx.insert(memberships).values({ tenantId: tenant, userId: staff, role: "warehouse" }),
  );
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${second})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.delete(operatorLogTable).where(eq(operatorLogTable.actorId, operator));
  await owner.$client.end();
  await app.$client.end();
});

describe("Betreiber-Bereich", () => {
  it("zeigt Kennzahlen und Firmen nur einer bestehenden Person", async () => {
    const stats = await operatorStats(app, operator);
    expect(stats.tenants).toBeGreaterThanOrEqual(2);
    const [row] = await operatorTenants(app, operator, { search: `berg-${run}` });
    expect(row).toMatchObject({
      tenantId: tenant,
      ownerEmail: `mer-${run}@wawisys.test`,
      members: 2,
      shopStatus: "draft",
      blockedAt: null,
    });
    expect(await operatorTenants(app, operator, { search: `mer-${run}@` })).toHaveLength(2);
    const members = await operatorUsers(app, operator, { tenantId: tenant });
    expect(members.map((m) => [m.userId, m.role]).sort()).toEqual(
      [
        [merchant, "owner"],
        [staff, "warehouse"],
      ].sort(),
    );
    // Unbekannte Person: nichts
    expect(await operatorTenants(app, "gibt-es-nicht", { search: `berg-${run}` })).toEqual([]);
    expect(await blockTenant(app, "gibt-es-nicht", tenant, "x")).toBe("actor");
  });

  it("die App schreibt Sperren und Protokoll nie selbst", async () => {
    await expect(
      withTenant(app, tenant, (tx) =>
        tx.insert(tenantBlocks).values({ tenantId: tenant, reason: "x" }),
      ),
    ).rejects.toThrow();
    await expect(app.select().from(userBlocks)).rejects.toThrow();
    await expect(app.select().from(operatorLogTable)).rejects.toThrow();
  });

  it("Firma sperren: Shop, Schlüssel und Abo-Planer ruhen; Entsperren hebt alles auf", async () => {
    const key = generateApiKey();
    await withTenant(app, tenant, (tx) =>
      tx.insert(apiKeys).values({
        tenantId: tenant,
        name: "Test",
        prefix: key.prefix,
        hash: key.hash,
        scopes: ["products:read"],
        createdBy: merchant,
      }),
    );
    expect(await findApiKeyByHash(app, key.hash)).not.toBeNull();
    expect(await findShopBySlug(app, `berg-${run}`)).not.toBeNull();

    expect(await blockTenant(app, operator, tenant, "Verdacht auf Betrug")).toBeNull();
    expect(await blockTenant(app, operator, tenant, "nochmal")).toBe("already");
    expect(await findShopBySlug(app, `berg-${run}`)).toBeNull();
    expect(await isShopBlocked(app, { slug: `berg-${run}` })).toBe(true);
    expect(await isShopBlocked(app, { slug: `zweit-${run}` })).toBe(false);
    expect(await findApiKeyByHash(app, key.hash)).toBeNull();
    const own = await listUserTenants(app, merchant);
    expect(own.find((t) => t.tenantId === tenant)?.blocked).toBe(true);
    expect(own.find((t) => t.tenantId === second)?.blocked).toBe(false);
    // Die Firma sieht ihre eigene Sperre (Hinweis), die andere nicht
    expect(await withTenant(app, tenant, (tx) => ownTenantBlock(tx))).toMatchObject({
      reason: "Verdacht auf Betrug",
    });
    expect(await withTenant(app, second, (tx) => ownTenantBlock(tx))).toBeNull();
    const now = new Date();
    expect(await subscriptionDueTenants(app, now, now)).not.toContain(tenant);
    expect((await operatorTenants(app, operator, { tenantId: tenant }))[0]?.blockedReason).toBe(
      "Verdacht auf Betrug",
    );

    expect(await unblockTenant(app, operator, tenant)).toBeNull();
    expect(await unblockTenant(app, operator, tenant)).toBe("not_blocked");
    expect(await findShopBySlug(app, `berg-${run}`)).not.toBeNull();
    expect(await findApiKeyByHash(app, key.hash)).not.toBeNull();
  });

  it("Firma intern führen und zurück, mit Protokoll", async () => {
    const plan = async () =>
      (await owner.select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, second)))[0]
        ?.plan;
    expect(await setTenantPlan(app, `fremd-${run}`, second, "internal", "x")).toBe("actor");
    expect(await setTenantPlan(app, operator, randomUUID(), "internal", "x")).toBe("not_found");
    expect(await setTenantPlan(app, operator, second, "free", "x")).toBe("unchanged");
    expect(await setTenantPlan(app, operator, second, "internal", "Eigener Shop")).toBeNull();
    expect(await plan()).toBe("internal");
    expect((await operatorTenants(app, operator, { tenantId: second }))[0]?.plan).toBe("internal");
    const [entry] = (await operatorLog(app, operator, 50)).filter(
      (e) => e.action === "tenant_plan",
    );
    expect(entry).toMatchObject({
      tenantId: second,
      reason: "Eigener Shop",
      detail: { from: "free", to: "internal" },
    });
    expect(await setTenantPlan(app, operator, second, "free", "zurück")).toBeNull();
    expect(await plan()).toBe("free");
  });

  it("Person sperren beendet Sitzungen; sich selbst nicht", async () => {
    await owner.insert(session).values({
      id: `s-${run}`,
      token: `t-${run}`,
      userId: staff,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(await blockUser(app, operator, operator, "x")).toBe("self");
    expect(await blockUser(app, operator, staff, "Spam")).toBeNull();
    expect(await userBlockReason(app, staff)).toBe("Spam");
    expect(await owner.select().from(session).where(eq(session.userId, staff))).toEqual([]);
    expect((await operatorUsers(app, operator, { search: `staff-${run}` }))[0]?.blockedReason).toBe(
      "Spam",
    );
    // Eine gesperrte Person kann nicht als Betreiber handeln
    expect(await blockTenant(app, staff, second, "x")).toBe("actor");
    expect(await unblockUser(app, operator, staff)).toBeNull();
    expect(await userBlockReason(app, staff)).toBeNull();
  });

  it("Löschen: keine interne Firma, keine Inhaber; alles steht im Protokoll", async () => {
    expect(await operatorDeleteUser(app, operator, merchant)).toBe("owner");
    expect(await operatorDeleteUser(app, operator, operator)).toBe("self");

    // Wie beim Inhaber: interne Firmen nie (echte Rechnungen ebenso, gleiche Prüfung)
    await owner.update(tenants).set({ plan: "internal" }).where(eq(tenants.id, second));
    expect(await operatorDeleteTenant(app, operator, second)).toBe("internal");
    await owner.update(tenants).set({ plan: "free" }).where(eq(tenants.id, second));
    expect(await operatorDeleteTenant(app, operator, second)).toBeNull();
    expect(await operatorTenants(app, operator, { tenantId: second })).toEqual([]);

    expect(await operatorDeleteUser(app, operator, staff)).toBeNull();
    const log = await operatorLog(app, operator, 50);
    const mine = log.filter((l) => l.actorEmail === `op-${run}@wawisys.test`).map((l) => l.action);
    expect(mine).toEqual(
      expect.arrayContaining([
        "tenant_blocked",
        "tenant_unblocked",
        "user_blocked",
        "user_unblocked",
        "tenant_deleted",
        "user_deleted",
      ]),
    );
    expect(
      log.find((l) => l.action === "tenant_deleted" && l.tenantId === second)?.detail,
    ).toMatchObject({ name: `Zweit ${run}` });
  });
});
