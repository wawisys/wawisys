import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  findOAuthActor,
  listOAuthConnections,
  revokeOAuthConnection,
  setOAuthTenant,
} from "./queries/oauth.js";
import { createTenant } from "./queries/tenants.js";
import { memberships, oauthAccessToken, oauthClient, tenants, user } from "./schema/index.js";

/* Token-Prüfung des Claude-Connectors gegen wawisys_test, als App-Rolle. */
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
const RESOURCE = "https://app.wawisys.test/mcp";
const clientId = `client-${run}`;
let tenant = "";
let other = "";
let userId = "";

async function token(hash: string, extra: Partial<typeof oauthAccessToken.$inferInsert> = {}) {
  await owner.insert(oauthAccessToken).values({
    id: randomUUID(),
    token: hash,
    clientId,
    userId,
    resources: [RESOURCE],
    scopes: ["openid"],
    expiresAt: new Date(Date.now() + 3600_000),
    ...extra,
  });
}

beforeAll(async () => {
  await runMigrations(owner);
  userId = randomUUID();
  await app.insert(user).values({ id: userId, name: "oauth", email: `oauth-${run}@wawisys.test` });
  tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: "OAuth A",
    slug: `oauth-a-${run}`,
  });
  const otherUser = randomUUID();
  await app.insert(user).values({ id: otherUser, name: "x", email: `oauth-x-${run}@wawisys.test` });
  other = await createTenant(app, {
    ownerUserId: otherUser,
    companyName: "OAuth B",
    slug: `oauth-b-${run}`,
  });
  await owner.insert(oauthClient).values({
    id: randomUUID(),
    clientId,
    name: "Claude",
    redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
  });
});

afterAll(async () => {
  await owner.delete(oauthClient).where(eq(oauthClient.clientId, clientId));
  await owner.delete(tenants).where(sql`${tenants.id} in (${tenant}, ${other})`);
  await owner.delete(user).where(sql`${user.email} like ${`%-${run}@wawisys.test`}`);
  await owner.$client.end();
  await app.$client.end();
});

describe("Claude-Connector (OAuth)", () => {
  it("Token gilt nur mit Firmenwahl, für genau diese Ressource, solange gültig", async () => {
    await token(`gut-${run}`);
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toBeNull();
    await withTenant(app, tenant, (tx) =>
      setOAuthTenant(tx, { userId, clientId, tenantId: tenant }),
    );
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toMatchObject({
      tenantId: tenant,
      role: "owner",
    });
    expect(await findOAuthActor(app, `gut-${run}`, "https://andere.test/mcp")).toBeNull();
    await token(`alt-${run}`, { expiresAt: new Date(Date.now() - 1000) });
    expect(await findOAuthActor(app, `alt-${run}`, RESOURCE)).toBeNull();
    await token(`weg-${run}`, { revoked: new Date() });
    expect(await findOAuthActor(app, `weg-${run}`, RESOURCE)).toBeNull();
  });

  it("Firma eines anderen Mandanten lässt sich nicht wählen (RLS)", async () => {
    await expect(
      withTenant(app, tenant, (tx) => setOAuthTenant(tx, { userId, clientId, tenantId: other })),
    ).rejects.toThrow();
  });

  it("deaktivierte App und entfernte Mitgliedschaft sperren sofort", async () => {
    await owner
      .update(oauthClient)
      .set({ disabled: true })
      .where(eq(oauthClient.clientId, clientId));
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toBeNull();
    await owner
      .update(oauthClient)
      .set({ disabled: false })
      .where(eq(oauthClient.clientId, clientId));
    await owner.delete(memberships).where(eq(memberships.userId, userId));
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toBeNull();
    await owner.insert(memberships).values({ tenantId: tenant, userId, role: "admin" });
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toMatchObject({ role: "admin" });
  });

  it("Trennen löscht Zuordnung und Tokens", async () => {
    expect(
      (await withTenant(app, tenant, (tx) => listOAuthConnections(tx))).map((c) => c.name),
    ).toEqual(["Claude"]);
    expect(await withTenant(app, other, (tx) => listOAuthConnections(tx))).toEqual([]);
    expect(
      await withTenant(app, tenant, (tx) => revokeOAuthConnection(tx, { userId, clientId })),
    ).toBe(true);
    expect(await findOAuthActor(app, `gut-${run}`, RESOURCE)).toBeNull();
    const left = await owner
      .select()
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.clientId, clientId));
    expect(left).toEqual([]);
  });
});
