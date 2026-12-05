import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  getPaymentAccount,
  missingMollieScopes,
  mollieAccess,
  mollieUsable,
  saveMollieOAuth,
  savePaymentAccount,
  setMollieLiveReady,
} from "./queries/payments.js";
import { createTenant } from "./queries/tenants.js";
import { paymentAccounts, tenants, user } from "./schema/index.js";
import { loadSecretKeys, seal, sealContext } from "./secret-box.js";

/* Mollie Connect (Punkt 44) gegen wawisys_test, als App-Rolle; Mollie selbst ist nachgebaut. */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 4 },
);
const SECRET = loadSecretKeys({
  encryptionKeys: `k1:${randomBytes(32).toString("base64")}`,
  production: false,
  devSecret: "",
  legacy: [],
});
const config = {
  clientId: "app_test",
  clientSecret: "geheim",
  tokenUrl: "https://mollie.test/oauth2/tokens",
  secretKeys: SECRET,
};
const run = randomUUID().slice(0, 8);
const ids: string[] = [];

async function makeTenant(label: string) {
  const id = randomUUID();
  await app.insert(user).values({ id, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: id,
    companyName: label,
    slug: `${label}-${run}`,
  });
  ids.push(tenant);
  return tenant;
}

beforeAll(async () => {
  await runMigrations(owner);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  if (ids.length) await owner.delete(tenants).where(sql`${tenants.id} in ${ids}`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Mollie Connect", () => {
  it("speichert die Verbindung verschlüsselt und ersetzt einen Schlüssel", async () => {
    const tenant = await makeTenant("mollie-a");
    await withTenant(app, tenant, (tx) =>
      savePaymentAccount(tx, tenant, {
        provider: "mollie",
        mode: "test",
        secretEncrypted: seal(
          "test_abc",
          SECRET,
          sealContext("payment_accounts.secret_encrypted", tenant),
        ),
        keyHint: "_abc",
      }),
    );
    await withTenant(app, tenant, (tx) =>
      saveMollieOAuth(
        tx,
        tenant,
        {
          refreshToken: "refresh_1",
          accessToken: "access_1",
          expiresIn: 3600,
          profileId: "pfl_ABC1234",
          accountName: "Mollie GmbH",
          liveReady: false,
          scope: "payments.read payments.write",
        },
        SECRET,
      ),
    );
    const [raw] = await owner
      .select()
      .from(paymentAccounts)
      .where(sql`tenant_id = ${tenant}`);
    expect(raw).toMatchObject({ auth: "oauth", profileId: "pfl_ABC1234", liveReady: false });
    expect(raw!.secretEncrypted).not.toContain("refresh_1");
    expect(raw!.accessTokenEncrypted).not.toContain("access_1");
    // Gültiges Zugriffs-Token: keine Anfrage bei Mollie
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const access = await withTenant(app, tenant, (tx) => mollieAccess(tx, config));
    expect(access).toEqual({ token: "access_1", oauth: true, profileId: "pfl_ABC1234" });
    expect(fetchSpy).not.toHaveBeenCalled();
    // Andere Firmen sehen die Verbindung nicht
    const other = await makeTenant("mollie-b");
    expect(await withTenant(app, other, (tx) => getPaymentAccount(tx, "mollie"))).toBeNull();
  });

  it("erneuert ein ablaufendes Zugriffs-Token und speichert es", async () => {
    const tenant = await makeTenant("mollie-c");
    await withTenant(app, tenant, (tx) =>
      saveMollieOAuth(
        tx,
        tenant,
        {
          refreshToken: "refresh_c",
          accessToken: "access_alt",
          expiresIn: 30,
          profileId: "pfl_C",
          accountName: null,
          liveReady: true,
          scope: null,
        },
        SECRET,
      ),
    );
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      expect(String(init.body)).toContain("grant_type=refresh_token");
      expect(String(init.body)).toContain("refresh_token=refresh_c");
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Basic ${Buffer.from("app_test:geheim").toString("base64")}`,
      );
      return Response.json({ access_token: "access_neu", expires_in: 3600 });
    });
    vi.stubGlobal("fetch", fetchSpy);
    const access = await withTenant(app, tenant, (tx) => mollieAccess(tx, config));
    expect(access?.token).toBe("access_neu");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // Beim nächsten Mal liegt das neue Token bereit
    const again = await withTenant(app, tenant, (tx) => mollieAccess(tx, config));
    expect(again?.token).toBe("access_neu");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("Mollie im Shop: Schlüssel nach Modus, OAuth live erst nach Freischaltung", async () => {
    const tenant = await makeTenant("mollie-d");
    await withTenant(app, tenant, (tx) =>
      saveMollieOAuth(
        tx,
        tenant,
        {
          refreshToken: "r",
          accessToken: "a",
          expiresIn: 3600,
          profileId: "pfl_D",
          accountName: null,
          liveReady: false,
          scope: "payments.read payments.write",
        },
        SECRET,
      ),
    );
    let account = await withTenant(app, tenant, (tx) => getPaymentAccount(tx, "mollie"));
    expect([mollieUsable(account, false), mollieUsable(account, true)]).toEqual([true, false]);
    await withTenant(app, tenant, (tx) => setMollieLiveReady(tx, true));
    account = await withTenant(app, tenant, (tx) => getPaymentAccount(tx, "mollie"));
    expect([mollieUsable(account, false), mollieUsable(account, true)]).toEqual([true, true]);
    expect(account?.mode).toBe("live");
    const key = { ...account!, auth: "api_key" as const, mode: "test" as const };
    expect([mollieUsable(key, false), mollieUsable(key, true)]).toEqual([true, false]);
    expect(mollieUsable(null, false)).toBe(false);
    // Berechtigungen: fehlende werden gemeldet, Schlüssel brauchen keine
    expect(missingMollieScopes(account, ["payments.read", "mandates.write"])).toEqual([
      "mandates.write",
    ]);
    expect(missingMollieScopes(key, ["mandates.write"])).toEqual([]);
  });
});
