import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { symmetricEncrypt } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { connectShippingAccount, getShippingAccount } from "./queries/shipping.js";
import { createTenant } from "./queries/tenants.js";
import { rekeyOAuthClientSecrets, rekeySecrets, rekeyValue } from "./rekey.js";
import { oauthClient, tenants, user, webhookEndpoints } from "./schema/index.js";
import {
  loadSecretKeys,
  OAUTH_CLIENT_SECRET_CONTEXT,
  open,
  openClientSecret,
  seal,
  sealContext,
} from "./secret-box.js";

/* Verschlüsselte Werte auf den aktiven Schlüssel von ENCRYPTION_KEYS bringen (upgrade-secrets.ts). */
const owner = createDb(
  process.env.TEST_MIGRATION_DATABASE_URL ??
    "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys_test",
  { max: 1 },
);
const app = createDb(
  process.env.TEST_DATABASE_URL ?? "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_test",
  { max: 2 },
);
const run = randomUUID().slice(0, 8);
const AUTH = `auth-${run}-mindestens-32-zeichen-lang`;
const PAYMENT = `zahlung-${run}-mindestens-32-zeichen`;
const k = () => randomBytes(32).toString("base64");
const K0 = `k0:${k()}`;
const K1 = `k1:${k()}`;
const keysOf = (spec: string) =>
  loadSecretKeys({
    encryptionKeys: spec,
    production: true,
    devSecret: "",
    legacy: [AUTH, PAYMENT],
  });
const OLD = keysOf(K0);
const NEW = keysOf(`${K1},${K0}`);
let tenant = "";

beforeAll(async () => {
  await runMigrations(owner);
  const userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "rk", email: `rk-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "Rekey",
    slug: `rk-${run}`,
  });
});

afterAll(async () => {
  await owner.delete(oauthClient).where(sql`${oauthClient.clientId} like ${`rk-${run}-%`}`);
  await owner.delete(tenants).where(eq(tenants.id, tenant));
  await owner.delete(user).where(sql`${user.email} = ${`rk-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

/** Altformat bis 11/2026 (v1.<iv>.<tag>.<daten>) */
function sealDotted(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const key = createHash("sha256").update(`wawisys:secret-box:${secret}`).digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

describe("Geheimnisse umstellen", () => {
  it("rekeyValue: alter Schlüssel und Altformat → aktiv, aktuell bleibt, fremd ist unlesbar", () => {
    const ctx = sealContext("webhook_endpoints.secret_encrypted", tenant);
    const next = rekeyValue(seal("geheim", OLD, ctx), NEW, ctx);
    expect((next as string).startsWith("v1:k1:")).toBe(true);
    expect(open(next as string, NEW, ctx)).toBe("geheim");
    expect((rekeyValue(sealDotted("alt", AUTH), NEW, ctx) as string).startsWith("v1:k1:")).toBe(
      true,
    );
    expect(rekeyValue(seal("geheim", NEW, ctx), NEW, ctx)).toBeNull();
    expect(rekeyValue(seal("geheim", keysOf(`k9:${k()}`), ctx), NEW, ctx)).toBe(false);
    expect(rekeyValue(seal("geheim", OLD, ctx), NEW, `${ctx}x`)).toBe(false);
  });

  it("Versandzugang und Webhook: Probelauf ändert nichts, dann umgestellt, dann idempotent", async () => {
    const legacyHook = sealDotted("alt-whsec", AUTH);
    await withTenant(app, tenant, async (tx) => {
      await connectShippingAccount(tx, tenant, {
        provider: "dhl",
        publicKey: "gkp",
        secretEncrypted: seal(
          "dhl-passwort",
          OLD,
          sealContext("shipping_accounts.secret_encrypted", tenant),
        ),
        keyHint: "gkp",
      });
      await tx.insert(webhookEndpoints).values({
        tenantId: tenant,
        url: "https://example.com/alt",
        events: ["order.created"],
        secretEncrypted: legacyHook,
      });
    });
    const hook = async () =>
      (await withTenant(app, tenant, (tx) => tx.select().from(webhookEndpoints))).find(
        (h) => h.url === "https://example.com/alt",
      )!.secretEncrypted;

    const dry = await rekeySecrets(owner, NEW, { dryRun: true });
    expect(dry.rekeyed).toBeGreaterThanOrEqual(2);
    expect(await hook()).toBe(legacyHook);

    await rekeySecrets(owner, NEW);
    const account = await withTenant(app, tenant, (tx) => getShippingAccount(tx, "dhl"));
    expect(account!.secretEncrypted.startsWith("v1:k1:")).toBe(true);
    expect(
      open(
        account!.secretEncrypted,
        NEW,
        sealContext("shipping_accounts.secret_encrypted", tenant),
      ),
    ).toBe("dhl-passwort");
    const upgraded = await hook();
    expect(
      open(upgraded, keysOf(K1), sealContext("webhook_endpoints.secret_encrypted", tenant)),
    ).toBe("alt-whsec");

    await rekeySecrets(owner, NEW);
    expect(await hook()).toBe(upgraded);
  });

  it("oauth_client.client_secret: Better Auth und Klartext → versiegelt, Hash bleibt", async () => {
    const encrypted = await symmetricEncrypt({ key: AUTH, data: "client-geheim" });
    const hashed = createHash("sha256").update("x").digest("base64url");
    const rows = [
      { id: `rk-${run}-a`, clientSecret: encrypted },
      { id: `rk-${run}-b`, clientSecret: "abcdefghijklmnopqrstuvwxyzABCDEF" },
      { id: `rk-${run}-c`, clientSecret: hashed },
    ];
    await owner
      .insert(oauthClient)
      .values(
        rows.map((r) => ({ ...r, clientId: r.id, redirectUris: ["https://example.com/cb"] })),
      );
    const stored = async (id: string) =>
      (await owner.select().from(oauthClient).where(eq(oauthClient.id, id)))[0]!.clientSecret!;

    const dry = await rekeyOAuthClientSecrets(owner, NEW, { dryRun: true });
    expect(dry.rekeyed).toBeGreaterThanOrEqual(2);
    expect(dry.hashed).toBeGreaterThanOrEqual(1);
    expect(await stored(`rk-${run}-a`)).toBe(encrypted);

    await rekeyOAuthClientSecrets(owner, NEW);
    const a = await stored(`rk-${run}-a`);
    const b = await stored(`rk-${run}-b`);
    expect(a.startsWith("v1:k1:")).toBe(true);
    expect(openClientSecret(a, NEW)).toBe("client-geheim");
    expect(open(b, NEW, OAUTH_CLIENT_SECRET_CONTEXT)).toBe("abcdefghijklmnopqrstuvwxyzABCDEF");
    expect(await stored(`rk-${run}-c`)).toBe(hashed);

    await rekeyOAuthClientSecrets(owner, NEW);
    expect(await stored(`rk-${run}-a`)).toBe(a);
  });
});
