import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { createCustomer, getCustomer } from "./queries/customers.js";
import { saveCustomerGroup, setCustomerGroup } from "./queries/customer-groups.js";
import {
  applyGroupAssignments,
  planGroupAssignments,
  type GroupAssignmentInput,
} from "./queries/group-assignment.js";
import { createTenant } from "./queries/tenants.js";
import { tenants, user } from "./schema/index.js";

/* Kunden den Gruppen zuordnen (Sprint C18): planen, anwenden, Mandantentrennung. */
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

async function setup() {
  const userId = randomUUID();
  const label = `zuordnung-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const customer = (lastName: string, email: string | null) =>
    inTenant((tx) =>
      createCustomer(tx, tenant, {
        email,
        firstName: "",
        lastName,
        company: null,
        phone: null,
        billingAddress: null,
        shippingAddress: null,
        note: "",
      }),
    );
  const group = (name: string) =>
    inTenant((tx) => saveCustomerGroup(tx, tenant, { name, percent: 10, showNet: false }));
  const plan = (rows: GroupAssignmentInput[]) => inTenant((tx) => planGroupAssignments(tx, rows));
  const groupOf = async (id: string) =>
    (await inTenant((tx) => getCustomer(tx, id)))!.customerGroupId;
  return { tenant, inTenant, customer, group, plan, groupOf };
}

describe("Kunden den Gruppen zuordnen (C18)", () => {
  it("ordnet per Nummer oder E-Mail zu, nimmt heraus und lässt alle anderen", async () => {
    const t = await setup();
    const a = await t.customer("A", "a@example.com");
    const b = await t.customer("B", "b@example.com");
    const c = await t.customer("C", null);
    const d = await t.customer("D", "d@example.com");
    const dealers = await t.group("Händler");
    const gastro = await t.group("Gastro");
    await t.inTenant((tx) => setCustomerGroup(tx, b.id, gastro));
    await t.inTenant((tx) => setCustomerGroup(tx, d.id, gastro));

    const plan = await t.plan([
      { line: 2, number: a.number, email: "A@example.com", group: "händler" },
      { line: 3, email: "B@Example.com", group: null },
      { line: 4, number: c.number, group: "Händler" },
    ]);
    expect(plan.problems).toEqual([]);
    expect(plan.withoutEmail).toBe(1);
    // Planen speichert nichts
    expect(await t.groupOf(a.id)).toBeNull();
    await t.inTenant((tx) => applyGroupAssignments(tx, plan.changes));
    expect(await t.groupOf(a.id)).toBe(dealers);
    expect(await t.groupOf(b.id)).toBeNull();
    expect(await t.groupOf(c.id)).toBe(dealers);
    expect(await t.groupOf(d.id)).toBe(gastro);

    const again = await t.plan([{ line: 2, number: a.number, group: "Händler" }]);
    expect(again).toMatchObject({ changes: [], unchanged: 1, problems: [] });
  });

  it("nennt unbekannte Kunden und Gruppen, falsche Nummern und doppelte Zeilen", async () => {
    const t = await setup();
    const a = await t.customer("A", "a@example.com");
    await t.group("Händler");
    const plan = await t.plan([
      { line: 2, number: a.number, email: "fremd@example.com", group: "Händler" },
      { line: 3, number: 99999, group: "Händler" },
      { line: 4, email: "niemand@example.com", group: "Händler" },
      { line: 5, number: a.number, group: "Vereine" },
      { line: 6, number: a.number, group: "Händler" },
      { line: 7, email: "a@example.com", group: null },
    ]);
    expect(plan.changes).toHaveLength(1);
    expect(plan.problems.map((p) => p.line)).toEqual([2, 3, 4, 5, 7]);
    // Adressen stehen nicht in den Meldungen
    expect(JSON.stringify(plan.problems)).not.toContain("@");
  });

  it("sieht weder Kunden noch Gruppen eines anderen Shops", async () => {
    const one = await setup();
    const two = await setup();
    const own = await one.customer("A", "a@example.com");
    const foreign = await two.customer("A", "nur-hier@example.com");
    await one.group("Händler");
    await two.group("Gastro");
    const plan = await one.plan([
      { line: 2, email: "nur-hier@example.com", group: "Händler" },
      { line: 3, number: own.number, group: "Gastro" },
    ]);
    expect(plan.changes).toEqual([]);
    expect(plan.problems).toHaveLength(2);
    // Auch mit bekannter ID ändert sich beim fremden Kunden nichts
    await one.inTenant((tx) =>
      applyGroupAssignments(tx, [{ customerId: foreign.id, groupId: null }]),
    );
    expect(await two.groupOf(foreign.id)).toBeNull();
  });
});
