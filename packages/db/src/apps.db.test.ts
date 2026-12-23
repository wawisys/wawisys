import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  AppError,
  installApp,
  joinAppWaitlist,
  listAppEvents,
  listAppWaitlist,
  listInstalledApps,
  uninstallApp,
} from "./queries/apps.js";
import { createTenant } from "./queries/tenants.js";
import { appInstallations, tenants, user } from "./schema/index.js";

/* App-Marktplatz gegen wawisys_test, als App-Rolle. */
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
let tenantA = "";
let tenantB = "";
let ownerA = "";
let ownerB = "";

async function newUser(name: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name, email: `${name}-${run}@wawisys.test` });
  return id;
}

beforeAll(async () => {
  await runMigrations(owner);
  ownerA = await newUser("apps-a");
  ownerB = await newUser("apps-b");
  tenantA = await createTenant(app, {
    ownerUserId: ownerA,
    companyName: "Apps A",
    slug: `apps-a-${run}`,
  });
  tenantB = await createTenant(app, {
    ownerUserId: ownerB,
    companyName: "Apps B",
    slug: `apps-b-${run}`,
  });
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("App-Marktplatz", () => {
  it("Tenant A sieht die Installationen von B nicht", async () => {
    await withTenant(app, tenantB, (tx) =>
      installApp(tx, tenantB, {
        appId: "shopify",
        permissions: ["import:run", "products:write"],
        userId: ownerB,
        role: "owner",
      }),
    );
    const seenByA = await withTenant(app, tenantA, (tx) => listInstalledApps(tx));
    expect(seenByA.map((i) => i.appId)).not.toContain("shopify");
    const seenByB = await withTenant(app, tenantB, (tx) => listInstalledApps(tx));
    expect(seenByB.map((i) => i.appId)).toEqual(["shopify"]);
  });

  it("lehnt Rechte über der eigenen Rolle ab", async () => {
    // Versand darf Bestellungen versenden, aber keine Artikel ändern
    await expect(
      withTenant(app, tenantA, (tx) =>
        installApp(tx, tenantA, {
          appId: "dhl",
          permissions: ["orders:ship", "products:write"],
          userId: ownerA,
          role: "shipping",
        }),
      ),
    ).rejects.toThrow(AppError);
    // Verwaltung hat kein Teamrecht
    await expect(
      withTenant(app, tenantA, (tx) =>
        installApp(tx, tenantA, {
          appId: "x",
          permissions: ["team:write"],
          userId: ownerA,
          role: "admin",
        }),
      ),
    ).rejects.toThrow("dieses Recht hast du selbst nicht");
    const installed = await withTenant(app, tenantA, (tx) => listInstalledApps(tx));
    expect(installed).toHaveLength(0);
  });

  it("installiert einmal, entfernt sofort und behält den Verlauf", async () => {
    const install = () =>
      withTenant(app, tenantA, (tx) =>
        installApp(tx, tenantA, {
          appId: "claude",
          permissions: ["products:read", "reports:read"],
          userId: ownerA,
          role: "owner",
        }),
      );
    await install();
    await expect(install()).rejects.toThrow("schon installiert");
    expect(
      await withTenant(app, tenantA, (tx) => uninstallApp(tx, { appId: "claude", userId: ownerA })),
    ).toBe(true);
    expect(await withTenant(app, tenantA, (tx) => listInstalledApps(tx))).toHaveLength(0);
    await install();
    const events = await withTenant(app, tenantA, (tx) => listAppEvents(tx, "claude"));
    expect(events.map((e) => e.action)).toEqual(["installed", "uninstalled", "installed"]);
    expect(events[0]?.by).toBe(`apps-a-${run}@wawisys.test`);
  });

  it("Verlauf lässt sich nicht löschen oder umschreiben", async () => {
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.delete(appInstallations).where(eq(appInstallations.appId, "claude")),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx
          .update(appInstallations)
          .set({ grantedPermissions: ["team:write"] })
          .where(eq(appInstallations.appId, "claude")),
      ),
    ).rejects.toThrow();
  });

  it("Benachrichtigen merkt sich die App einmal je Person", async () => {
    await withTenant(app, tenantA, async (tx) => {
      await joinAppWaitlist(tx, tenantA, { appId: "marktplaetze", userId: ownerA });
      await joinAppWaitlist(tx, tenantA, { appId: "marktplaetze", userId: ownerA });
    });
    expect(await withTenant(app, tenantA, (tx) => listAppWaitlist(tx, ownerA))).toEqual([
      "marktplaetze",
    ]);
    expect(await withTenant(app, tenantB, (tx) => listAppWaitlist(tx, ownerA))).toEqual([]);
  });
});
