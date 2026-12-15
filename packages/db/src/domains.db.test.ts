import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  addDomain,
  deleteDomain,
  deleteUnverifiedDomains,
  listDomains,
  primaryDomain,
  setPrimaryDomain,
  updateDomainCheck,
} from "./queries/domains.js";
import { findShopByHostname } from "./queries/lookup.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, shops, tenants, user } from "./schema/index.js";

/* Eigene Domains gegen wawisys_test, als App-Rolle. */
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

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}
const shopOf = async (t: string) => (await withTenant(app, t, (tx) => tx.select().from(shops)))[0]!;

beforeAll(async () => {
  await runMigrations(owner);
  tenant = await makeTenant("dom-a");
  other = await makeTenant("dom-b");
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Domains", () => {
  it("legt an, reiht die Prüfung ein, gehört nur einem Shop", async () => {
    const shop = await shopOf(tenant);
    const host = `shop-${run}.example.org`;
    const domain = await withTenant(app, tenant, (tx) => addDomain(tx, tenant, shop.id, host));
    expect(domain.verifyToken).toMatch(/^wawisys-[0-9a-f]{32}$/);
    const queued = await withTenant(app, tenant, (tx) =>
      tx.select().from(jobs).where(eq(jobs.type, "domain_check")),
    );
    expect(queued.map((j) => (j.payload as { domainId: string }).domainId)).toContain(domain.id);

    // Doppelt in derselben Firma: abgelehnt
    await expect(
      withTenant(app, tenant, (tx) => addDomain(tx, tenant, shop.id, host)),
    ).rejects.toThrow(/bereits eingetragen/);
    // Noch ohne Nachweis blockiert der Eintrag keine andere Firma (sonst Domain-Squatting)
    const otherShop = await shopOf(other);
    const claim = await withTenant(app, other, (tx) => addDomain(tx, other, otherShop.id, host));
    expect(claim.verifyToken).not.toBe(domain.verifyToken);
  });

  it("Shop erst nach Nachweis erreichbar, Hauptadresse erst mit Zertifikat", async () => {
    const shop = await shopOf(tenant);
    const [domain] = await withTenant(app, tenant, (tx) => listDomains(tx));
    expect(await findShopByHostname(app, domain!.hostname)).toBeNull();
    await withTenant(app, tenant, (tx) =>
      updateDomainCheck(tx, domain!.id, { dnsStatus: "verified", verifiedAt: new Date() }),
    );
    expect((await findShopByHostname(app, domain!.hostname))?.shopId).toBe(shop.id);

    // Nachgewiesen: Für andere Firmen ist sie jetzt vergeben, ihr alter Eintrag kann nicht mehr
    // nachgewiesen werden
    const otherShop = await shopOf(other);
    const [claim] = (await withTenant(app, other, (tx) => listDomains(tx))).filter(
      (d) => d.hostname === domain!.hostname,
    );
    await expect(
      withTenant(app, other, (tx) =>
        updateDomainCheck(tx, claim!.id, { dnsStatus: "verified", verifiedAt: new Date() }),
      ),
    ).rejects.toThrow();
    await withTenant(app, other, (tx) => deleteDomain(tx, claim!.id));
    await expect(
      withTenant(app, other, (tx) => addDomain(tx, other, otherShop.id, domain!.hostname)),
    ).rejects.toThrow(/bereits mit einem Shop verbunden/);

    expect(await withTenant(app, tenant, (tx) => setPrimaryDomain(tx, domain!.id))).toBe(false);
    await withTenant(app, tenant, (tx) =>
      updateDomainCheck(tx, domain!.id, { sslStatus: "active" }),
    );
    expect(await withTenant(app, tenant, (tx) => setPrimaryDomain(tx, domain!.id))).toBe(true);
    expect(await withTenant(app, tenant, (tx) => primaryDomain(tx, shop.id))).toBe(
      domain!.hostname,
    );
    await withTenant(app, tenant, (tx) => setPrimaryDomain(tx, null));
    expect(await withTenant(app, tenant, (tx) => primaryDomain(tx, shop.id))).toBeNull();
  });

  it("unbestätigte Domains verschwinden nach 24 Stunden, bestätigte bleiben", async () => {
    const shop = await shopOf(other);
    const old = `alt-${run}.example.org`;
    const fresh = `neu-${run}.example.org`;
    const verified = `ok-${run}.example.org`;
    for (const host of [old, fresh, verified]) {
      await withTenant(app, other, (tx) => addDomain(tx, other, shop.id, host));
    }
    // Alter und Nachweis setzt der Besitzer – die App kann created_at nicht zurückdatieren
    await owner.execute(
      sql`update domains set created_at = now() - interval '25 hours' where hostname in (${old}, ${verified})`,
    );
    await owner.execute(
      sql`update domains set dns_status = 'verified', verified_at = now() where hostname = ${verified}`,
    );
    expect(await deleteUnverifiedDomains(app)).toBeGreaterThanOrEqual(1);
    const left = (await withTenant(app, other, (tx) => listDomains(tx))).map((d) => d.hostname);
    expect(left).not.toContain(old);
    expect(left).toEqual(expect.arrayContaining([fresh, verified]));
    // Jetzt ist die Domain wieder frei, auch für eine andere Firma
    const mine = await shopOf(tenant);
    await withTenant(app, tenant, (tx) => addDomain(tx, tenant, mine.id, old));
  });
});
