import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.js";
import { runMigrations } from "./migrations.js";
import { deleteTenant } from "./queries/tenants.js";
import { memberships, subscriptionContracts, tenants, user } from "./schema/index.js";
import { worldFactory } from "./subscription-world.js";

/* Firma löschen (30.10.): nur Inhaber, nie intern, nicht mit echten Rechnungen, Tarif, Domain. */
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
const world = worldFactory(app, run, created);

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

type World = Awaited<ReturnType<typeof world>>;

async function ownerOf(w: World): Promise<string> {
  const [m] = await owner
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(sql`${memberships.tenantId} = ${w.tenant} and ${memberships.role} = 'owner'`);
  return m!.userId;
}

const exists = async (id: string) =>
  (await owner.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, id))).length > 0;

describe("Firma löschen", () => {
  it("Inhaber löscht die Firma samt Abos, Bestellungen und Mitgliedschaften; Konto bleibt", async () => {
    const w = await world();
    const userId = await ownerOf(w);
    expect(await deleteTenant(app, w.tenant, userId)).toBeNull();
    expect(await exists(w.tenant)).toBe(false);
    expect(
      await owner
        .select()
        .from(subscriptionContracts)
        .where(eq(subscriptionContracts.tenantId, w.tenant)),
    ).toEqual([]);
    expect(await owner.select().from(user).where(eq(user.id, userId))).toHaveLength(1);
  });

  it("verweigert: fremdes Konto, andere Rolle, interne Firma", async () => {
    const w = await world();
    const userId = await ownerOf(w);
    expect(await deleteTenant(app, w.tenant, "jemand-anders")).toBe("not_owner");
    await owner
      .update(memberships)
      .set({ role: "admin" })
      .where(sql`${memberships.tenantId} = ${w.tenant}`);
    expect(await deleteTenant(app, w.tenant, userId)).toBe("not_owner");
    await owner
      .update(memberships)
      .set({ role: "owner" })
      .where(sql`${memberships.tenantId} = ${w.tenant}`);
    await owner.update(tenants).set({ plan: "internal" }).where(eq(tenants.id, w.tenant));
    expect(await deleteTenant(app, w.tenant, userId)).toBe("internal");
    expect(await exists(w.tenant)).toBe(true);
  });

  it("verweigert mit echter Rechnung, laufendem Tarif oder eigener Domain; Testrechnung geht", async () => {
    const w = await world({ prepayment: true });
    const userId = await ownerOf(w);
    const invoice = (test: boolean) =>
      owner.execute(sql`insert into invoices (tenant_id, order_id, test, number, display_number, data, file_path)
        values (${w.tenant}, ${w.first.id}, ${test}, 1, 'R-1', '{}'::jsonb, 'x.pdf')`);
    await invoice(false);
    expect(await deleteTenant(app, w.tenant, userId)).toBe("invoices");
    await owner.execute(sql`delete from invoices where tenant_id = ${w.tenant}`);
    await invoice(true);

    await owner.execute(sql`insert into subscriptions (tenant_id, plan, billing, net_cents, status)
      values (${w.tenant}, 'start', 'monthly', 190, 'active')`);
    expect(await deleteTenant(app, w.tenant, userId)).toBe("subscription");
    await owner.execute(
      sql`update subscriptions set status = 'cancelled' where tenant_id = ${w.tenant}`,
    );

    await owner.execute(sql`insert into domains (tenant_id, shop_id, hostname, verify_token)
      select ${w.tenant}, id, ${`shop-${run}.example`}, 'x' from shops where tenant_id = ${w.tenant}`);
    expect(await deleteTenant(app, w.tenant, userId)).toBe("domains");
    await owner.execute(sql`delete from domains where tenant_id = ${w.tenant}`);

    expect(await deleteTenant(app, w.tenant, userId)).toBeNull();
    expect(await exists(w.tenant)).toBe(false);
  });
});
