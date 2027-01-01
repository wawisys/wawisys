import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { getProduct, listProducts, saveProduct } from "./queries/catalog.js";
import { closeAccount } from "./queries/customer-account.js";
import {
  cancelRestockAlert,
  confirmRestockAlert,
  deleteStaleRestockAlerts,
  finishRestockAlert,
  queueRestockMails,
  requestRestockAlert,
  RESTOCK_CONFIRMS_PER_DAY,
  restockAlertForToken,
  restockAlertTenants,
  restockMailContext,
  restockWaiting,
  resumeRestockAlert,
  setRestockAlertsEnabled,
} from "./queries/restock.js";
import { saveSet } from "./queries/sets.js";
import { bookStock } from "./queries/stock.js";
import { createTenant } from "./queries/tenants.js";
import { jobs, products, restockAlerts, shops, tenants, user } from "./schema/index.js";

/* Mail „Wieder da“ (Sprint C15). */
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
  const label = `wieder-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  const [shop] = await inTenant((tx) => tx.select().from(shops));
  return { tenant, inTenant, shopId: shop!.id, email: `kundin-${label}-${run}@example.com` };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function product(s: Setup, title: string, stock = 0, price = 900) {
  return s.inTenant(async (tx) => {
    const id = await saveProduct(tx, s.tenant, {
      title,
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        {
          optionValues: {},
          sku: `${title.slice(0, 3)}-${randomUUID().slice(0, 6)}`,
          ean: null,
          priceGross: price,
          taxRate: 19,
        },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    if (stock > 0)
      await bookStock(tx, s.tenant, { variantId: variant, quantity: stock, reason: "receipt" });
    return { id, variant };
  });
}

const DAY = 86_400_000;

/** Shop mit eingeschalteter Funktion */
async function ready() {
  const s = await setup();
  await s.inTenant((tx) => setRestockAlertsEnabled(tx, true));
  return s;
}

const request = (s: Setup, variantId: string, email = s.email, now = new Date(), member = false) =>
  s.inTenant((tx) =>
    requestRestockAlert(tx, s.tenant, { variantId, email, consentText: "Ja", member }, now),
  );

/** Eingereihte Mails einer Vorlage, neueste zuletzt */
const mails = (s: Setup, template: string) =>
  s.inTenant(async (tx) =>
    (await tx.select().from(jobs).where(eq(jobs.type, "mail")).orderBy(jobs.createdAt))
      .map((j) => j.payload as { template: string; alertId: string; token?: string })
      .filter((p) => p.template === template),
  );

async function confirmed(s: Setup, variantId: string, email = s.email) {
  await request(s, variantId, email);
  const token = (await mails(s, "restock_confirm")).at(-1)!.token!;
  expect(await s.inTenant((tx) => confirmRestockAlert(tx, token))).toBe(true);
  return token;
}

const receive = (s: Setup, variantId: string, quantity: number) =>
  s.inTenant((tx) => bookStock(tx, s.tenant, { variantId, quantity, reason: "receipt" }));
const queue = (s: Setup) => s.inTenant((tx) => queueRestockMails(tx, s.tenant));

describe("Mail „Wieder da“", () => {
  it("geht erst nach dem Einschalten und nur bei ausverkauften, aktiven Artikeln", async () => {
    const s = await setup();
    const p = await product(s, "Tasse");
    expect(await request(s, p.variant)).toBe("gone");
    await s.inTenant((tx) => setRestockAlertsEnabled(tx, true));
    expect(await request(s, p.variant)).toBe("ok");
    expect(await request(s, (await product(s, "Teller", 3)).variant)).toBe("available");
    expect(await request(s, randomUUID())).toBe("gone");
    const members = await product(s, "Clubtasse");
    await s.inTenant((tx) =>
      tx.update(products).set({ membersOnly: true }).where(eq(products.id, members.id)),
    );
    expect(await request(s, members.variant)).toBe("gone");
    expect(await request(s, members.variant, s.email, new Date(), true)).toBe("ok");
    await s.inTenant((tx) =>
      tx.update(products).set({ active: false }).where(eq(products.id, p.id)),
    );
    expect(await request(s, p.variant, `neu-${s.email}`)).toBe("gone");
  });

  it("schreibt genau einmal, und nur nach der Bestätigung", async () => {
    const s = await ready();
    const p = await product(s, "Kanne");
    await confirmed(s, p.variant);
    await request(s, p.variant, `offen-${s.email}`);
    expect(await queue(s)).toBe(0);
    expect(await restockAlertTenants(app)).toContain(s.tenant);

    await receive(s, p.variant, 2);
    expect(await queue(s)).toBe(1);
    expect(await queue(s)).toBe(0);
    const [mail] = await mails(s, "restock_available");
    const context = await s.inTenant((tx) => restockMailContext(tx, mail!.alertId));
    expect(context).toMatchObject({ email: s.email, title: "Kanne", stock: 2, active: true });
    expect(context!.path).toMatch(/^\/produkt\/kanne.*\?variante=Kan-/);

    await s.inTenant((tx) => finishRestockAlert(tx, mail!.alertId));
    const left = await s.inTenant((tx) => tx.select().from(restockAlerts));
    expect(left.map((a) => a.email)).toEqual([`offen-${s.email}`]);
    expect(await restockAlertTenants(app)).not.toContain(s.tenant);
  });

  it("wartet weiter, wenn die Ware vor dem Versand schon wieder weg ist", async () => {
    const s = await ready();
    const p = await product(s, "Vase");
    await confirmed(s, p.variant);
    await receive(s, p.variant, 1);
    expect(await queue(s)).toBe(1);
    const [mail] = await mails(s, "restock_available");
    await s.inTenant((tx) => resumeRestockAlert(tx, mail!.alertId));
    expect(await queue(s)).toBe(1);
  });

  it("schreibt nicht, solange der Artikel inaktiv ist", async () => {
    const s = await ready();
    const p = await product(s, "Schale");
    await confirmed(s, p.variant);
    await receive(s, p.variant, 1);
    await s.inTenant((tx) =>
      tx.update(products).set({ active: false }).where(eq(products.id, p.id)),
    );
    expect(await queue(s)).toBe(0);
  });

  it("rechnet Sets aus ihren Inhalten", async () => {
    const s = await ready();
    const part = await product(s, "Becher", 1);
    const set = await product(s, "Becherset");
    await s.inTenant((tx) =>
      saveSet(tx, s.tenant, set.id, [{ variantId: part.variant, quantity: 2 }]),
    );
    await confirmed(s, set.variant);
    expect(await queue(s)).toBe(0);
    await receive(s, part.variant, 1);
    expect(await queue(s)).toBe(1);
  });

  it("schickt keine doppelten Bestätigungen und höchstens 5 am Tag", async () => {
    const s = await ready();
    const p = await product(s, "Krug");
    expect(await request(s, p.variant)).toBe("ok");
    expect(await request(s, p.variant, s.email.toUpperCase())).toBe("ok");
    expect(await mails(s, "restock_confirm")).toHaveLength(1);
    // Am nächsten Tag ein neuer Link; der alte gilt dann nicht mehr
    const old = (await mails(s, "restock_confirm"))[0]!.token!;
    await request(s, p.variant, s.email, new Date(Date.now() + DAY + 1000));
    expect(await mails(s, "restock_confirm")).toHaveLength(2);
    expect(await s.inTenant((tx) => confirmRestockAlert(tx, old))).toBe(false);

    const other = `viele-${s.email}`;
    for (let i = 0; i <= RESTOCK_CONFIRMS_PER_DAY; i++)
      expect(await request(s, (await product(s, `Glas ${i}`)).variant, other)).toBe("ok");
    expect(await mails(s, "restock_confirm")).toHaveLength(2 + RESTOCK_CONFIRMS_PER_DAY);
  });

  it("Link: abgelaufen nach 7 Tagen, austragen löscht die Adresse", async () => {
    const s = await ready();
    const p = await product(s, "Topf");
    await request(s, p.variant);
    const first = (await mails(s, "restock_confirm"))[0]!.token!;
    const late = new Date(Date.now() + 8 * DAY);
    expect(await s.inTenant((tx) => restockAlertForToken(tx, first, late))).toBeNull();
    expect(await s.inTenant((tx) => confirmRestockAlert(tx, first))).toBe(true);
    // Bestätigt gilt der Link weiter – zum Austragen
    expect(await s.inTenant((tx) => restockAlertForToken(tx, first, late))).toMatchObject({
      confirmed: true,
    });
    await s.inTenant((tx) => cancelRestockAlert(tx, first));
    expect(await s.inTenant((tx) => tx.select().from(restockAlerts))).toEqual([]);
  });

  it("zählt Wartende im Admin, nur im eigenen Mandanten", async () => {
    const s = await ready();
    const other = await ready();
    const p = await product(s, "Dose");
    const token = await confirmed(s, p.variant);
    await confirmed(s, p.variant, `zwei-${s.email}`);
    await request(s, p.variant, `offen-${s.email}`);
    expect((await s.inTenant((tx) => restockWaiting(tx, [p.variant]))).get(p.variant)).toBe(2);
    const [listed] = await s.inTenant((tx) => listProducts(tx, { q: "Dose" }));
    expect(listed!.waiting).toBe(2);

    expect(await other.inTenant((tx) => restockWaiting(tx, [p.variant]))).toEqual(new Map());
    expect(await other.inTenant((tx) => restockAlertForToken(tx, token))).toBeNull();
    expect(await request(other, p.variant)).toBe("gone");
  });

  it("räumt auf: Konto schließen, unbestätigt, nach einem Jahr, unzustellbar", async () => {
    const s = await ready();
    const p = await product(s, "Korb");
    await confirmed(s, p.variant);
    await s.inTenant((tx) => closeAccount(tx, s.email));
    expect(await s.inTenant((tx) => tx.select().from(restockAlerts))).toEqual([]);

    for (const name of ["offen", "jahr", "fehler"])
      await confirmed(s, p.variant, `${name}-${s.email}`);
    await confirmed(s, p.variant, `bleibt-${s.email}`);
    const age = (name: string, set: ReturnType<typeof sql>) =>
      s.inTenant((tx) =>
        tx.execute(sql`update restock_alerts set ${set} where email = ${`${name}-${s.email}`}`),
      );
    await age("offen", sql`confirmed_at = null, confirm_sent_at = now() - interval '8 days'`);
    await age("jahr", sql`confirmed_at = now() - interval '13 months'`);
    await age("fehler", sql`notified_at = now() - interval '8 days'`);
    expect(await deleteStaleRestockAlerts(app)).toBeGreaterThanOrEqual(3);
    const left = await s.inTenant((tx) => tx.select().from(restockAlerts));
    expect(left.map((a) => a.email)).toEqual([`bleibt-${s.email}`]);
  });
});
