import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  createCustomer,
  customerEmailTaken,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
  type CustomerInput,
} from "./queries/customers.js";
import { createTenant } from "./queries/tenants.js";
import { customers, tenants, user } from "./schema/index.js";
import { eq, sql } from "drizzle-orm";

/* Kunden gegen wawisys_test, als App-Rolle. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 8 },
);
const run = randomUUID().slice(0, 8);
let tenantA = "";
let tenantB = "";

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  return createTenant(app, { ownerUserId: id, companyName: label, slug: `${label}-${run}` });
}

const input = (overrides: Partial<CustomerInput> = {}): CustomerInput => ({
  email: null,
  firstName: "Erika",
  lastName: "Mustermann",
  company: null,
  phone: null,
  billingAddress: {
    name: "Erika Mustermann",
    street: "Heidestraße 17",
    postalCode: "51147",
    city: "Köln",
    country: "DE",
  },
  shippingAddress: null,
  note: "",
  ...overrides,
});

beforeAll(async () => {
  await runMigrations(owner);
  tenantA = await makeTenant("kd-a");
  tenantB = await makeTenant("kd-b");
});

afterAll(async () => {
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenantA}, ${tenantB})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Kunden", () => {
  it("vergibt fortlaufende Nummern je Tenant ab 10001, auch gleichzeitig", async () => {
    const created = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        withTenant(app, tenantA, (tx) =>
          createCustomer(tx, tenantA, input({ email: `k${i}-${run}@x.de` })),
        ),
      ),
    );
    expect(created.map((c) => c.number).sort()).toEqual([10001, 10002, 10003, 10004, 10005]);
    const b = await withTenant(app, tenantB, (tx) => createCustomer(tx, tenantB, input()));
    expect(b.number).toBe(10001);
  });

  it("Blättern: gleicher Anlagezeitpunkt liefert jeden Kunden genau einmal", async () => {
    const tenant = await makeTenant("kd-seiten");
    try {
      const paged = await withTenant(app, tenant, async (tx) => {
        const ids: string[] = [];
        for (let i = 0; i < 12; i++) ids.push((await createCustomer(tx, tenant, input())).id);
        // Rückwärts schreiben, damit die Ablage in der Tabelle nicht zufällig schon zur ID passt
        const sameTime = new Date("2026-12-29T20:00:00.000Z");
        for (const id of [...ids].sort().reverse())
          await tx.update(customers).set({ createdAt: sameTime }).where(eq(customers.id, id));
        const pages: string[] = [];
        for (let offset = 0; offset < 12; offset += 5)
          pages.push(...(await listCustomers(tx, undefined, 5, offset)).map((c) => c.id));
        return { pages, sorted: ids.sort() };
      });
      expect(paged.pages).toEqual(paged.sorted);
    } finally {
      await owner.delete(tenants).where(eq(tenants.id, tenant));
    }
  });

  it("E-Mail je Tenant eindeutig, klein geschrieben", async () => {
    expect(await withTenant(app, tenantA, (tx) => customerEmailTaken(tx, `K0-${run}@x.de`))).toBe(
      true,
    );
    expect(await withTenant(app, tenantB, (tx) => customerEmailTaken(tx, `k0-${run}@x.de`))).toBe(
      false,
    );
    await expect(
      withTenant(app, tenantA, (tx) =>
        createCustomer(tx, tenantA, input({ email: `k0-${run}@x.de` })),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(app, tenantA, (tx) =>
        createCustomer(tx, tenantA, input({ email: `GROSS-${run}@x.de` })),
      ),
    ).rejects.toThrow(); // CHECK: nur Kleinschreibung
  });

  it("sucht nach Name, Firma, E-Mail und Nummer; Tenants getrennt", async () => {
    const c = await withTenant(app, tenantA, (tx) =>
      createCustomer(
        tx,
        tenantA,
        input({ firstName: "Max", lastName: "Muster", company: "Muster GmbH" }),
      ),
    );
    for (const q of ["max muster", "muster gmbh", String(c.number)]) {
      const found = await withTenant(app, tenantA, (tx) => listCustomers(tx, q));
      expect(found.map((x) => x.id)).toContain(c.id);
    }
    expect(await withTenant(app, tenantB, (tx) => getCustomer(tx, c.id))).toBeNull();
    expect(
      await withTenant(app, tenantB, (tx) => updateCustomer(tx, c.id, input({ lastName: "X" }))),
    ).toBe(false);
  });

  it("bearbeiten und löschen", async () => {
    const c = await withTenant(app, tenantA, (tx) =>
      createCustomer(tx, tenantA, input({ lastName: "Alt" })),
    );
    await withTenant(app, tenantA, (tx) =>
      updateCustomer(
        tx,
        c.id,
        input({
          lastName: "Neu",
          shippingAddress: {
            name: "Packstation",
            street: "Packstation 123",
            postalCode: "10115",
            city: "Berlin",
            country: "DE",
          },
        }),
      ),
    );
    expect(await withTenant(app, tenantA, (tx) => getCustomer(tx, c.id))).toMatchObject({
      lastName: "Neu",
      number: c.number,
      shippingAddress: { city: "Berlin" },
    });
    await withTenant(app, tenantA, (tx) => deleteCustomer(tx, c.id));
    expect(await withTenant(app, tenantA, (tx) => getCustomer(tx, c.id))).toBeNull();
  });
});
