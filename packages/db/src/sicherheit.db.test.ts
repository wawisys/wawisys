import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateApiKey } from "./api-keys.js";
import { createDb, withTenant } from "./client.js";
import { createPendingSubscription, BillingError } from "./queries/billing.js";
import { findApiKeyByHash } from "./queries/lookup.js";
import { createTenant } from "./queries/tenants.js";
import { can, ROLES, scopesWithinRole, type Role } from "./roles.js";
import {
  apiKeys,
  companyProfiles,
  customers,
  memberships,
  subscriptions,
  user,
} from "./schema/index.js";

/*
 * Die Fragen aus der Sicherheitsprüfung vom 26.10.2026 als Test – sie werden bei jedem CI-Lauf
 * neu beantwortet (ENTWICKLERREGELN.md Abschnitt 5):
 *   1. Kann Firma A Daten von Firma B sehen oder ändern?
 *   2. Kann eine Rolle wie „Versand“ den Tarif kündigen oder sich mehr Rechte verschaffen?
 * Frage 3 (PayPal-Webhook fälschen) prüfen apps/admin/src/app/api/paypal/webhook/route.test.ts
 * und paypal.test.ts, Frage 4 (interne Server über den Import) safe-fetch.test.ts und
 * url-check.test.ts.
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
let ownerA = "";
let ownerB = "";
let staffA = "";

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return id;
}

/** Schlüssel in Firma A, angelegt von `createdBy` */
async function keyOf(createdBy: string, scopes: string[]): Promise<string> {
  const key = generateApiKey();
  await withTenant(app, tenantA, (tx) =>
    tx.insert(apiKeys).values({
      tenantId: tenantA,
      name: "Test",
      prefix: key.prefix,
      hash: key.hash,
      scopes,
      createdBy,
    }),
  );
  return key.hash;
}

async function setRole(userId: string, role: Role) {
  await withTenant(app, tenantA, (tx) =>
    tx
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.tenantId, tenantA), eq(memberships.userId, userId))),
  );
}

beforeAll(async () => {
  const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
  await migrate(owner, { migrationsFolder });
  ownerA = await createUser("sa");
  ownerB = await createUser("sb");
  staffA = await createUser("sv");
  tenantA = await createTenant(app, {
    companyName: "Sicher A",
    slug: `sa-${run}`,
    ownerUserId: ownerA,
  });
  tenantB = await createTenant(app, {
    companyName: "Sicher B",
    slug: `sb-${run}`,
    ownerUserId: ownerB,
  });
  // Ein Tarif braucht die Anschrift der Firma (T3)
  await withTenant(app, tenantA, (tx) =>
    tx
      .update(companyProfiles)
      .set({ street: "Teststraße 1", postalCode: "20095", city: "Hamburg" }),
  );
  await withTenant(app, tenantA, (tx) =>
    tx.insert(memberships).values({ tenantId: tenantA, userId: staffA, role: "admin" }),
  );
  await withTenant(app, tenantB, async (tx) => {
    await tx
      .insert(customers)
      .values({ tenantId: tenantB, number: 1, email: `kunde-${run}@b.test` });
    await tx.insert(subscriptions).values({
      tenantId: tenantB,
      plan: "shop",
      billing: "yearly",
      netCents: 10000,
      status: "active",
      paypalId: `I-B-${run}`,
    });
  });
});

afterAll(async () => {
  await owner.execute(sql`delete from tenants where id in (${tenantA}, ${tenantB})`);
  await owner.execute(sql`delete from "user" where id in (${ownerA}, ${ownerB}, ${staffA})`);
  await owner.$client.end();
  await app.$client.end();
});

describe("1. Firma A sieht und ändert keine Daten von Firma B", () => {
  it("Kunden und Abo von B sind für A unsichtbar", async () => {
    await withTenant(app, tenantA, async (tx) => {
      expect(await tx.select().from(customers)).toHaveLength(0);
      expect(await tx.select().from(subscriptions)).toHaveLength(0);
    });
  });

  it("A kann B weder ändern noch löschen noch Zeilen in B anlegen", async () => {
    await withTenant(app, tenantA, async (tx) => {
      const changed = await tx
        .update(subscriptions)
        .set({ status: "cancelled" })
        .where(eq(subscriptions.tenantId, tenantB))
        .returning();
      expect(changed).toHaveLength(0);
      expect(
        await tx.delete(customers).where(eq(customers.tenantId, tenantB)).returning(),
      ).toHaveLength(0);
    });
    await expect(
      withTenant(app, tenantA, (tx) =>
        tx.insert(customers).values({ tenantId: tenantB, number: 99, email: "x@b.test" }),
      ),
    ).rejects.toThrow();
    await withTenant(app, tenantB, async (tx) => {
      const [sub] = await tx.select().from(subscriptions);
      expect(sub?.status).toBe("active");
    });
  });

  it("ein API-Schlüssel von A gilt nur für A", async () => {
    const hash = await keyOf(ownerA, ["customers:read"]);
    expect((await findApiKeyByHash(app, hash))?.tenantId).toBe(tenantA);
  });
});

describe("2. Rollen: Versand kündigt keinen Tarif, niemand bekommt mehr Rechte", () => {
  it("nur der Inhaber darf den Tarif abschließen und kündigen", () => {
    const withBilling = (Object.keys(ROLES) as Role[]).filter((r) => can(r, "billing:write"));
    expect(withBilling).toEqual(["owner"]);
    expect(can("shipping", "billing:write")).toBe(false);
  });

  it("nur der Inhaber verwaltet das Team (kein Weg zur Inhaber-Rolle)", () => {
    const withTeam = (Object.keys(ROLES) as Role[]).filter((r) => can(r, "team:write"));
    expect(withTeam).toEqual(["owner"]);
  });

  it("ein Schlüssel hat nie mehr Rechte als die Rolle", () => {
    expect(
      scopesWithinRole(["products:read", "products:write", "stock:write"], "warehouse"),
    ).toEqual(["products:read", "stock:write"]);
    // Versand: orders:read enthält den Umsatzbericht, orders:write das Bezahlt-Markieren
    expect(scopesWithinRole(["orders:read", "orders:write"], "shipping")).toEqual([]);
  });

  it("Schlüssel endet, wenn die Person das Team verlässt", async () => {
    const hash = await keyOf(staffA, ["products:read", "orders:read"]);
    expect(await findApiKeyByHash(app, hash)).not.toBeNull();
    await withTenant(app, tenantA, (tx) =>
      tx
        .delete(memberships)
        .where(and(eq(memberships.tenantId, tenantA), eq(memberships.userId, staffA))),
    );
    expect(await findApiKeyByHash(app, hash)).toBeNull();
    await withTenant(app, tenantA, (tx) =>
      tx.insert(memberships).values({ tenantId: tenantA, userId: staffA, role: "admin" }),
    );
  });

  it("Schlüssel endet, wenn die Person auf „Versand“ herabgestuft wird", async () => {
    const hash = await keyOf(staffA, ["products:read"]);
    await setRole(staffA, "shipping");
    expect(await findApiKeyByHash(app, hash)).toBeNull();
    await setRole(staffA, "admin");
    expect(await findApiKeyByHash(app, hash)).not.toBeNull();
  });

  it("Schlüssel ohne Ersteller gilt nicht", async () => {
    const key = generateApiKey();
    await withTenant(app, tenantA, (tx) =>
      tx.insert(apiKeys).values({
        tenantId: tenantA,
        name: "Ohne",
        prefix: key.prefix,
        hash: key.hash,
        scopes: ["products:read"],
      }),
    );
    expect(await findApiKeyByHash(app, key.hash)).toBeNull();
  });

  it("zwei Abschlüsse kurz nacheinander: der zweite wird abgewiesen", async () => {
    await withTenant(app, tenantA, (tx) =>
      createPendingSubscription(tx, tenantA, { plan: "shop", billing: "monthly", userId: ownerA }),
    );
    await expect(
      withTenant(app, tenantA, (tx) =>
        createPendingSubscription(tx, tenantA, {
          plan: "shop",
          billing: "monthly",
          userId: ownerA,
        }),
      ),
    ).rejects.toThrow(BillingError);
  });
});
