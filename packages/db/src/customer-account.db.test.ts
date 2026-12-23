import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { addToCart, createCart } from "./queries/cart.js";
import { getProduct, saveProduct } from "./queries/catalog.js";
import {
  ACCOUNT_LINK_MAIL,
  AccountError,
  closeAccount,
  getAccount,
  listAccountOrders,
  loginWithPassword,
  passwordProblem,
  requestAccountLink,
  saveAccountProfile,
  setAccountPassword,
} from "./queries/customer-account.js";
import { getCustomer, listCustomers } from "./queries/customers.js";
import { placeOrder } from "./queries/orders.js";
import { bookStock } from "./queries/stock.js";
import {
  consumePortalLink,
  PORTAL_SESSION_HOURS,
  portalSessionInfo,
} from "./queries/subscription-portal.js";
import { createTenant } from "./queries/tenants.js";
import {
  customers,
  jobs,
  shops,
  subscriptionPortalSessions,
  tenants,
  user,
} from "./schema/index.js";

/* Kundenkonto im Shop (Sprint C11): Passwort, Link, Sitzungen, Bestellungen, Adressen. */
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
const address = {
  name: "Erika Mustermann",
  street: "Hauptstr. 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
};
const PASSWORD = "richtig-langes-passwort";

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
  const label = `konto-${created.length}`;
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

/** Per Link anmelden (wie aus der Mail): gibt die Sitzung zurück */
async function linkLogin(s: Setup, email = s.email, now = new Date()) {
  await s.inTenant((tx) => requestAccountLink(tx, s.tenant, email, now));
  const [job] = await s.inTenant((tx) =>
    tx
      .select()
      .from(jobs)
      .where(sql`${jobs.payload}->>'template' = ${ACCOUNT_LINK_MAIL}`)
      .orderBy(sql`${jobs.createdAt} desc`)
      .limit(1),
  );
  const token = (job!.payload as { token: string }).token;
  const session = await s.inTenant((tx) => consumePortalLink(tx, s.tenant, token, now));
  expect(session).toBeTruthy();
  const info = await s.inTenant((tx) => portalSessionInfo(tx, session!, now));
  return { session: session!, info: info! };
}

async function order(s: Setup, email: string) {
  return s.inTenant(async (tx) => {
    const id = await saveProduct(tx, s.tenant, {
      title: "Tasse",
      description: "",
      categoryId: null,
      active: true,
      options: [],
      variants: [
        {
          optionValues: {},
          sku: `T-${randomUUID().slice(0, 6)}`,
          ean: null,
          priceGross: 900,
          taxRate: 19,
        },
      ],
    });
    const variant = (await getProduct(tx, id))!.variants[0]!.id;
    await bookStock(tx, s.tenant, { variantId: variant, quantity: 5, reason: "receipt" });
    const cartId = await createCart(tx, s.tenant, s.shopId);
    await addToCart(tx, s.tenant, cartId, variant, 2);
    return placeOrder(tx, {
      tenantId: s.tenant,
      shopId: s.shopId,
      cartId,
      // Groß geschrieben wie oft in der Kasse – das Konto findet die Bestellung trotzdem
      email: email.toUpperCase(),
      phone: null,
      billingAddress: address,
      shippingAddress: address,
      paymentProvider: "prepayment",
      note: "",
      test: false,
      smallBusiness: false,
      allowSubscriptions: false,
      sessionEmail: null,
    });
  });
}

describe("Kundenkonto", () => {
  it("Link anlegen → Passwort festlegen → mit Passwort anmelden, 30 Tage Sitzung", async () => {
    const s = await setup();
    const now = new Date();
    const { session, info } = await linkLogin(s, s.email, now);
    expect(info.method).toBe("link");
    expect((await s.inTenant((tx) => getAccount(tx, s.email))).hasPassword).toBe(false);

    await s.inTenant((tx) =>
      setAccountPassword(tx, s.tenant, s.email, {
        password: PASSWORD,
        session,
        method: info.method,
        sessionStartedAt: info.createdAt,
      }),
    );
    const account = await s.inTenant((tx) => getAccount(tx, s.email));
    expect(account.hasPassword).toBe(true);
    expect(account.number).toBeGreaterThanOrEqual(10001);
    // Hash ist Argon2id, nie das Passwort selbst
    const [row] = await s.inTenant((tx) =>
      tx.select().from(customers).where(eq(customers.email, s.email)),
    );
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row!.passwordHash).not.toContain(PASSWORD);

    expect(
      await s.inTenant((tx) => loginWithPassword(tx, s.tenant, s.email, "falsches-passwort")),
    ).toBeNull();
    expect(
      await s.inTenant((tx) => loginWithPassword(tx, s.tenant, "niemand@example.com", PASSWORD)),
    ).toBeNull();
    const second = await s.inTenant((tx) =>
      loginWithPassword(tx, s.tenant, ` ${s.email.toUpperCase()} `, PASSWORD, now),
    );
    expect(second).toBeTruthy();
    const secondInfo = await s.inTenant((tx) => portalSessionInfo(tx, second!, now));
    expect(secondInfo!.method).toBe("password");
    const [stored] = await s.inTenant((tx) =>
      tx
        .select()
        .from(subscriptionPortalSessions)
        .where(eq(subscriptionPortalSessions.method, "password")),
    );
    expect(stored!.expiresAt.getTime() - now.getTime()).toBe(PORTAL_SESSION_HOURS * 60 * 60_000);
    expect(PORTAL_SESSION_HOURS).toBe(30 * 24);
    // Nach 30 Tagen abgelaufen
    const later = new Date(now.getTime() + 31 * 24 * 60 * 60_000);
    expect(await s.inTenant((tx) => portalSessionInfo(tx, second!, later))).toBeNull();
  });

  it("Passwort ändern braucht das alte – außer direkt nach einem Link; andere Sitzungen enden", async () => {
    const s = await setup();
    const first = await linkLogin(s);
    await s.inTenant((tx) =>
      setAccountPassword(tx, s.tenant, s.email, {
        password: PASSWORD,
        session: first.session,
        method: "link",
        sessionStartedAt: first.info.createdAt,
      }),
    );
    const viaPassword = (await s.inTenant((tx) =>
      loginWithPassword(tx, s.tenant, s.email, PASSWORD),
    ))!;
    const info = (await s.inTenant((tx) => portalSessionInfo(tx, viaPassword)))!;
    const change = (current?: string) =>
      s.inTenant((tx) =>
        setAccountPassword(tx, s.tenant, s.email, {
          password: "noch-ein-langes-passwort",
          current,
          session: viaPassword,
          method: info.method,
          sessionStartedAt: info.createdAt,
        }),
      );
    await expect(change()).rejects.toThrow(AccountError);
    await expect(change("falsch-falsch-falsch")).rejects.toThrow(
      "Das bisherige Passwort stimmt nicht.",
    );
    await change(PASSWORD);
    // Die Link-Sitzung von vorhin ist beendet, die aktuelle bleibt
    expect(await s.inTenant((tx) => portalSessionInfo(tx, first.session))).toBeNull();
    expect(await s.inTenant((tx) => portalSessionInfo(tx, viaPassword))).not.toBeNull();

    // Passwort vergessen: neuer Link, dann ohne altes Passwort; nach 30 Minuten nicht mehr
    const reset = await linkLogin(s);
    await s.inTenant((tx) =>
      setAccountPassword(tx, s.tenant, s.email, {
        password: "drittes-langes-passwort",
        session: reset.session,
        method: "link",
        sessionStartedAt: reset.info.createdAt,
      }),
    );
    expect(
      await s.inTenant((tx) => loginWithPassword(tx, s.tenant, s.email, "drittes-langes-passwort")),
    ).toBeTruthy();
    await expect(
      s.inTenant((tx) =>
        setAccountPassword(
          tx,
          s.tenant,
          s.email,
          {
            password: "viertes-langes-passwort",
            session: reset.session,
            method: "link",
            sessionStartedAt: reset.info.createdAt,
          },
          new Date(reset.info.createdAt.getTime() + 31 * 60_000),
        ),
      ),
    ).rejects.toThrow("Das bisherige Passwort stimmt nicht.");

    expect(passwordProblem("kurz")).toBe("Das Passwort braucht mindestens 10 Zeichen.");
    expect(passwordProblem("x".repeat(129))).toBe("Das Passwort darf höchstens 128 Zeichen haben.");
  });

  it("zeigt nur die Bestellungen der eigenen Adresse, speichert Adressen, Hash nie im Admin", async () => {
    const s = await setup();
    await order(s, s.email);
    await order(s, s.email);
    await order(s, `andere-${run}@example.com`);
    const orders = await s.inTenant((tx) => listAccountOrders(tx, s.shopId, s.email));
    expect(orders).toHaveLength(2);
    expect(orders[0]!.items).toBe(2);
    expect(orders.every((o) => o.status === "new")).toBe(true);

    const { session, info } = await linkLogin(s);
    await s.inTenant((tx) =>
      setAccountPassword(tx, s.tenant, s.email, {
        password: PASSWORD,
        session,
        method: info.method,
        sessionStartedAt: info.createdAt,
      }),
    );
    await s.inTenant((tx) =>
      saveAccountProfile(tx, s.tenant, s.email, {
        firstName: "Erika",
        lastName: "Mustermann",
        company: null,
        phone: "030 123",
        billingAddress: address,
        shippingAddress: { ...address, street: "Packstation 101" },
      }),
    );
    const account = await s.inTenant((tx) => getAccount(tx, s.email));
    expect(account.shippingAddress!.street).toBe("Packstation 101");
    expect(account.phone).toBe("030 123");

    // Admin, REST-API und Export lesen über listCustomers/getCustomer – ohne Hash
    const list = await s.inTenant((tx) => listCustomers(tx, s.email));
    expect(list[0]!.passwordHash).toBeNull();
    expect(list[0]!.passwordSetAt).not.toBeNull();
    expect(
      (await s.inTenant((tx) => getCustomer(tx, account.customerId!)))!.passwordHash,
    ).toBeNull();

    // Konto schließen: Passwort weg, alle Sitzungen enden, Bestellungen bleiben
    await s.inTenant((tx) => closeAccount(tx, s.email));
    expect((await s.inTenant((tx) => getAccount(tx, s.email))).hasPassword).toBe(false);
    expect(await s.inTenant((tx) => portalSessionInfo(tx, session))).toBeNull();
    expect(await s.inTenant((tx) => loginWithPassword(tx, s.tenant, s.email, PASSWORD))).toBeNull();
    expect(await s.inTenant((tx) => listAccountOrders(tx, s.shopId, s.email))).toHaveLength(2);
  });

  it("RLS: Konto und Bestellungen eines anderen Shops bleiben unsichtbar", async () => {
    const a = await setup();
    const b = await setup();
    await order(a, a.email);
    const { session, info } = await linkLogin(a);
    await a.inTenant((tx) =>
      setAccountPassword(tx, a.tenant, a.email, {
        password: PASSWORD,
        session,
        method: info.method,
        sessionStartedAt: info.createdAt,
      }),
    );
    // Dieselbe Adresse beim anderen Shop: kein Konto, keine Bestellungen, keine Sitzung
    expect(await b.inTenant((tx) => loginWithPassword(tx, b.tenant, a.email, PASSWORD))).toBeNull();
    expect(await b.inTenant((tx) => listAccountOrders(tx, a.shopId, a.email))).toHaveLength(0);
    expect(await b.inTenant((tx) => portalSessionInfo(tx, session))).toBeNull();
    expect((await b.inTenant((tx) => getAccount(tx, a.email))).hasPassword).toBe(false);
  });
});
