import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, withTenant } from "./client.js";
import { runMigrations } from "./migrations.js";
import { createCustomer, deleteCustomer } from "./queries/customers.js";
import {
  approveCustomApp,
  createCustomApp,
  customAppPages,
  customAppConnections,
  deleteCustomApp,
  findAppByToken,
  findInstallableApp,
  findInstallationByCode,
  getCustomApp,
  listCustomAppInstallations,
  listCustomApps,
  redeemAppCode,
  removeCustomAppInstallation,
  rotateCustomAppSecret,
  updateCustomApp,
} from "./queries/custom-apps.js";
import {
  deleteWebhookEndpoint,
  enqueueEvent,
  enqueuePing,
  listWebhookEndpoints,
  setWebhookActive,
} from "./queries/webhooks.js";
import type { CustomAppInput } from "./custom-app-rules.js";
import { createTenant } from "./queries/tenants.js";
import { can, ROLE_KEYS, type Role } from "./roles.js";
import {
  appBlocks,
  customAppInstallations,
  jobs,
  products,
  tenants,
  user,
  webhookEndpoints,
} from "./schema/index.js";
import {
  appBlockStatus,
  claimAppBlock,
  dueAppBlocks,
  productAppBlocks,
  refreshAppBlocks,
  saveAppBlock,
  setAppBlockPosition,
  shopBlockOrigins,
} from "./queries/app-blocks.js";

/* Eigene Apps (Sprint F1): Zustimmung, Code, Zugang, Webhooks, Entfernen, Mandantentrennung. */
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

const INPUT: CustomAppInput = {
  name: "Kasse",
  redirectUrl: "https://kasse.example.com/verbunden",
  privacyUrl: "https://kasse.example.com/datenschutz",
  scopes: ["products:read", "customers:read"],
  webhookUrl: "https://kasse.example.com/webhook",
  webhookEvents: ["product.updated"],
  pageUrl: null,
  blockUrl: null,
};

async function firm() {
  const userId = randomUUID();
  const label = `app-${created.length}`;
  await app.insert(user).values({ id: userId, name: label, email: `${label}-${run}@wawisys.test` });
  const tenant = await createTenant(app, {
    ownerUserId: userId,
    companyName: label,
    slug: `${label}-${run}`,
  });
  created.push(tenant);
  const inTenant = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(app, tenant, fn);
  return { userId, label, tenant, inTenant };
}
type Firm = Awaited<ReturnType<typeof firm>>;

async function setup(input: Partial<CustomAppInput> = {}) {
  const dev = await firm();
  const shop = await firm();
  const custom = await dev.inTenant((tx) =>
    createCustomApp(tx, dev.tenant, dev.userId, { ...INPUT, ...input }),
  );
  return { dev, shop, custom };
}

const approve = (
  f: Firm,
  clientId: string,
  extra: Partial<Parameters<typeof approveCustomApp>[2]> = {},
) =>
  f.inTenant((tx) =>
    approveCustomApp(tx, f.tenant, {
      clientId,
      userId: f.userId,
      role: "owner",
      seenScopes: INPUT.scopes,
      codeChallenge: null,
      ...extra,
    }),
  );

async function redeem(
  custom: { clientId: string; secret: string },
  code: string,
  extra: { codeVerifier?: string; redirectUri?: string } = {},
) {
  const found = await findInstallationByCode(app, { ...custom, code });
  if (!found) return null;
  return withTenant(app, found.tenantId, (tx) =>
    redeemAppCode(tx, found.tenantId, {
      installationId: found.id,
      code,
      codeVerifier: extra.codeVerifier ?? null,
      redirectUri: extra.redirectUri ?? null,
      sealedWebhookSecret: "versiegelt",
      sealedSessionSecret: "versiegelt-seite",
    }),
  );
}

const queued = (f: Firm) =>
  f.inTenant(async (tx) =>
    (await tx.select({ payload: jobs.payload }).from(jobs)).map(
      (j) => j.payload as { event: { type: string; data: Record<string, unknown> } },
    ),
  );

describe("Eigene Apps (F1)", () => {
  it("Zustimmung → Code → Zugang mit genau den freigegebenen Rechten", async () => {
    const { dev, shop, custom } = await setup();
    const { code } = await approve(shop, custom.clientId);
    const access = (await redeem(custom, code))!;
    expect(access.scopes).toEqual(INPUT.scopes);
    expect(await findAppByToken(app, access.token)).toEqual({
      id: access.installationId,
      tenantId: shop.tenant,
      scopes: INPUT.scopes,
    });
    // Der Code gilt einmal, im Klartext steht nichts in der Datenbank
    expect(await redeem(custom, code)).toBeNull();
    const [row] = await owner
      .select()
      .from(customAppInstallations)
      .where(sql`${customAppInstallations.id} = ${access.installationId}`);
    expect(JSON.stringify(row)).not.toContain(access.token);
    expect(await dev.inTenant((tx) => customAppConnections(tx))).toEqual([
      { appId: custom.id, company: shop.label, connected: true },
    ]);
  });

  it("falsches Geheimnis, falsche Weiterleitung, PKCE und Ablauf geben keinen Zugang", async () => {
    const { shop, custom } = await setup();
    const verifier = "v".repeat(43);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const { code } = await approve(shop, custom.clientId, { codeChallenge: challenge });
    expect(await redeem({ ...custom, secret: "falsch" }, code)).toBeNull();
    expect(await redeem(custom, code)).toBeNull();
    expect(await redeem(custom, code, { codeVerifier: "x".repeat(43) })).toBeNull();
    expect(
      await redeem(custom, code, { codeVerifier: verifier, redirectUri: "https://evil.example" }),
    ).toBeNull();
    await shop.inTenant((tx) =>
      tx.update(customAppInstallations).set({ codeExpiresAt: sql`now() - interval '1 second'` }),
    );
    expect(await redeem(custom, code, { codeVerifier: verifier })).toBeNull();
    const fresh = await approve(shop, custom.clientId, { codeChallenge: challenge });
    expect(await redeem(custom, fresh.code, { codeVerifier: verifier })).not.toBeNull();
  });

  it("zwei gleichzeitige Einlösungen: eine gewinnt", async () => {
    const { shop, custom } = await setup();
    const { code } = await approve(shop, custom.clientId);
    const results = await Promise.all([redeem(custom, code), redeem(custom, code)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("gehört höchstens einer fremden Firma, auch bei gleichzeitiger Zustimmung", async () => {
    const { dev, shop, custom } = await setup();
    const other = await firm();
    // Die eigene Firma des Entwicklers zählt nicht mit
    await approve(dev, custom.clientId);
    const results = await Promise.allSettled([
      approve(shop, custom.clientId),
      approve(other, custom.clientId),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = results[0]!.status === "rejected" ? shop : other;
    expect((await loser.inTenant((tx) => findInstallableApp(tx, custom.clientId)))?.available).toBe(
      false,
    );
    expect(await loser.inTenant((tx) => listCustomAppInstallations(tx))).toEqual([]);
  });

  it("nie mehr Rechte als die Person, und nur die angezeigten", async () => {
    const { dev, shop, custom } = await setup();
    await expect(approve(shop, custom.clientId, { role: "warehouse" })).rejects.toThrow(
      /selbst nicht hast/,
    );
    await dev.inTenant((tx) =>
      updateCustomApp(tx, custom.id, { ...INPUT, scopes: [...INPUT.scopes, "customers:write"] }),
    );
    await expect(approve(shop, custom.clientId)).rejects.toThrow(/Rechte geändert/);
  });

  it("geänderte App: die Verbindung behält ihre Rechte bis zur neuen Zustimmung", async () => {
    const { dev, shop, custom } = await setup();
    const first = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    const scopes: CustomAppInput["scopes"] = [...INPUT.scopes, "stock:read"];
    await dev.inTenant((tx) => updateCustomApp(tx, custom.id, { ...INPUT, scopes }));
    expect((await findAppByToken(app, first.token))?.scopes).toEqual(INPUT.scopes);
    const again = await approve(shop, custom.clientId, { seenScopes: scopes });
    const second = (await redeem(custom, again.code))!;
    expect(second.installationId).toBe(first.installationId);
    expect(second.scopes).toEqual(scopes);
    expect(await findAppByToken(app, first.token)).toBeNull();
    // Nur ein Ziel, und nicht in der Liste der Webhooks des Händlers
    const [target, ...more] = await shop.inTenant((tx) => tx.select().from(webhookEndpoints));
    expect(more).toEqual([]);
    expect(await shop.inTenant((tx) => listWebhookEndpoints(tx))).toEqual([]);
    // … und dort auch nicht über ihre Kennung zu ändern
    await shop.inTenant(async (tx) => {
      await setWebhookActive(tx, target!.id, false);
      await deleteWebhookEndpoint(tx, target!.id);
      await enqueuePing(tx, shop.tenant, target!.id);
    });
    expect(await shop.inTenant((tx) => tx.select().from(webhookEndpoints))).toMatchObject([
      { id: target!.id, active: true },
    ]);
    expect(await queued(shop)).toEqual([]);
  });

  it("neues Geheimnis: altes gilt sofort nicht mehr, der Zugang bleibt", async () => {
    const { dev, shop, custom } = await setup();
    const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    const secret = await dev.inTenant((tx) => rotateCustomAppSecret(tx, custom.id));
    expect(await findAppByToken(app, access.token)).not.toBeNull();
    const { code } = await approve(shop, custom.clientId);
    expect(await redeem(custom, code)).toBeNull();
    expect(await redeem({ ...custom, secret }, code)).not.toBeNull();
  });

  it("meldet gewählte Ereignisse und Löschungen, beim Entfernen nur noch das Entfernen", async () => {
    const { shop, custom } = await setup();
    const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    const customer = await shop.inTenant((tx) =>
      createCustomer(tx, shop.tenant, {
        email: "weg@example.com",
        firstName: "",
        lastName: "Weg",
        company: null,
        phone: null,
        billingAddress: null,
        shippingAddress: null,
        note: "",
      }),
    );
    await shop.inTenant((tx) => deleteCustomer(tx, customer.id));
    await shop.inTenant((tx) => enqueueEvent(tx, shop.tenant, "product.updated", { id: "1" }));
    const events = await queued(shop);
    // customer.updated hat die App nicht gewählt
    expect(events.map((e) => e.event.type).sort()).toEqual(["customer.redact", "product.updated"]);
    const redact = events.find((e) => e.event.type === "customer.redact")!;
    expect(redact.event.data).toEqual({
      customer_id: customer.id,
      customer_number: customer.number,
    });

    const remove = () =>
      shop.inTenant((tx) =>
        removeCustomAppInstallation(tx, shop.tenant, {
          id: access.installationId,
          userId: shop.userId,
        }),
      );
    expect(await remove()).toBe(true);
    expect(await remove()).toBe(false);
    expect(await findAppByToken(app, access.token)).toBeNull();
    await shop.inTenant((tx) => enqueueEvent(tx, shop.tenant, "product.updated", { id: "2" }));
    expect((await queued(shop)).map((e) => e.event.type).sort()).toEqual([
      "app.uninstalled",
      "customer.redact",
      "product.updated",
    ]);
    // Neu verbinden geht, der alte Eintrag bleibt als Verlauf
    await approve(shop, custom.clientId);
    expect(await shop.inTenant((tx) => listCustomAppInstallations(tx))).toHaveLength(2);
  });

  it("App oder Firma des Entwicklers gelöscht: Zugang und Meldungen enden sofort", async () => {
    for (const how of ["app", "firma"] as const) {
      const { dev, shop, custom } = await setup();
      const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
      if (how === "app") await dev.inTenant((tx) => deleteCustomApp(tx, custom.id));
      else await owner.delete(tenants).where(sql`${tenants.id} = ${dev.tenant}`);
      expect(await findAppByToken(app, access.token)).toBeNull();
      expect(await shop.inTenant((tx) => tx.select().from(webhookEndpoints))).toEqual([]);
      const [row] = await shop.inTenant((tx) => listCustomAppInstallations(tx));
      expect(row).toMatchObject({ appId: null, tokenHash: null, appName: "Kasse" });
      expect(row!.removedAt).not.toBeNull();
    }
  });

  it("gesperrte Firma: kein Zugang", async () => {
    const { dev, shop, custom } = await setup();
    const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    await owner.execute(
      sql`insert into tenant_blocks (tenant_id, reason) values (${dev.tenant}, 'Test')`,
    );
    expect(await findAppByToken(app, access.token)).toBeNull();
    expect(await shop.inTenant((tx) => findInstallableApp(tx, custom.clientId))).toBeNull();
  });

  it("Mandantentrennung: fremde Apps und Verbindungen sind weder sichtbar noch änderbar", async () => {
    const { dev, shop, custom } = await setup();
    const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    expect(await shop.inTenant((tx) => listCustomApps(tx))).toEqual([]);
    expect(await shop.inTenant((tx) => customAppConnections(tx))).toEqual([]);
    await shop.inTenant((tx) => deleteCustomApp(tx, custom.id));
    await expect(shop.inTenant((tx) => rotateCustomAppSecret(tx, custom.id))).rejects.toThrow();
    expect(await dev.inTenant((tx) => getCustomApp(tx, custom.id))).not.toBeNull();
    expect(await dev.inTenant((tx) => listCustomAppInstallations(tx))).toEqual([]);
    expect(
      await dev.inTenant((tx) =>
        removeCustomAppInstallation(tx, dev.tenant, {
          id: access.installationId,
          userId: dev.userId,
        }),
      ),
    ).toBe(false);
    expect(await findAppByToken(app, access.token)).not.toBeNull();
  });

  it("App-Seite: erst verbunden, nur mit allen Rechten, weg nach dem Entfernen (F2)", async () => {
    const pageUrl = "https://kasse.example.com/seite";
    const { dev, shop, custom } = await setup({ pageUrl });
    const pages = (f: Firm, role: Role = "owner") => f.inTenant((tx) => customAppPages(tx, role));
    const { code, app: shown } = await approve(shop, custom.clientId);
    expect(shown.pageUrl).toBe(pageUrl);
    expect(await pages(shop)).toEqual([]);
    const access = (await redeem(custom, code))!;
    expect(access.session).toBe(true);
    expect(await pages(shop)).toEqual([
      {
        installationId: access.installationId,
        clientId: custom.clientId,
        name: "Kasse",
        developerName: dev.label,
        url: pageUrl,
        sessionSecretEncrypted: "versiegelt-seite",
      },
    ]);
    // Die App liest Kunden – eine Rolle ohne dieses Recht sieht die Seite nicht
    expect(ROLE_KEYS.filter((r) => !can(r, "customers:read"))).not.toEqual([]);
    for (const role of ROLE_KEYS)
      expect(await pages(shop, role), role).toHaveLength(
        can(role, "customers:read") && can(role, "products:read") ? 1 : 0,
      );
    expect(await pages(dev)).toEqual([]);

    // Neue Adresse gilt erst nach neuer Zustimmung
    await dev.inTenant((tx) =>
      updateCustomApp(tx, custom.id, { ...INPUT, pageUrl: "https://neu.example.com/" }),
    );
    expect((await pages(shop))[0]!.url).toBe(pageUrl);

    await shop.inTenant((tx) =>
      removeCustomAppInstallation(tx, shop.tenant, {
        id: access.installationId,
        userId: shop.userId,
      }),
    );
    expect(await pages(shop)).toEqual([]);
    const [row] = await shop.inTenant((tx) => listCustomAppInstallations(tx));
    expect(row!.sessionSecretEncrypted).toBeNull();
  });

  it("App-Seite: gesperrter Entwickler und App ohne Seite fehlen (F2)", async () => {
    const plain = await setup();
    const first = (await redeem(
      plain.custom,
      (await approve(plain.shop, plain.custom.clientId)).code,
    ))!;
    expect(first.session).toBe(false);
    expect(await plain.shop.inTenant((tx) => customAppPages(tx, "owner"))).toEqual([]);

    const { dev, shop, custom } = await setup({ pageUrl: "https://kasse.example.com/seite" });
    await redeem(custom, (await approve(shop, custom.clientId)).code);
    expect(await shop.inTenant((tx) => customAppPages(tx, "owner"))).toHaveLength(1);
    await owner.execute(
      sql`insert into tenant_blocks (tenant_id, reason) values (${dev.tenant}, 'Test')`,
    );
    expect(await shop.inTenant((tx) => customAppPages(tx, "owner"))).toEqual([]);
  });

  it("Shop-Block: vorgemerkt, geholt, gezeigt, nach dem Entfernen weg (F3)", async () => {
    const blockUrl = "https://kasse.example.com/block";
    const { dev, shop, custom } = await setup({ blockUrl });
    const access = (await redeem(custom, (await approve(shop, custom.clientId)).code))!;
    const id = access.installationId;
    const productId = await shop.inTenant(async (tx) => {
      const [p] = await tx
        .insert(products)
        .values({ tenantId: shop.tenant, title: "Hemd", slug: "hemd" })
        .returning({ id: products.id });
      return p!.id;
    });
    const view = () => shop.inTenant((tx) => productAppBlocks(tx, shop.tenant, productId));
    const due = async () =>
      (await dueAppBlocks(app, 1000)).filter((d) => d.tenantId === shop.tenant);

    // Ohne gewählten Platz passiert nichts, auch nicht im Hintergrund
    expect(await view()).toEqual([]);
    expect(await due()).toEqual([]);
    expect(await shop.inTenant((tx) => shopBlockOrigins(tx))).toEqual([]);
    expect(await dev.inTenant((tx) => setAppBlockPosition(tx, id, "product_top"))).toBe(false);
    expect(await shop.inTenant((tx) => setAppBlockPosition(tx, id, "product_top"))).toBe(true);
    expect(await shop.inTenant((tx) => shopBlockOrigins(tx))).toEqual([
      "https://kasse.example.com",
    ]);

    // Zwei Besucher merken einmal vor
    await Promise.all([view(), view()]);
    const [job] = await due();
    expect(await due()).toHaveLength(1);
    const claim = () => shop.inTenant((tx) => claimAppBlock(tx, job!.id));
    expect(await claim()).toMatchObject({
      installationId: id,
      clientId: custom.clientId,
      blockUrl,
      position: "product_top",
      product: { id: productId, slug: "hemd", title: "Hemd", skus: [] },
    });
    expect(await claim()).toBeNull();

    const content = { title: "Größen", text: "Fällt klein aus.", table: null, embed: null };
    await shop.inTenant((tx) => saveAppBlock(tx, job!.id, { content, ttl: 3600 }));
    expect(await view()).toEqual([
      {
        installationId: id,
        appName: "Kasse",
        developerName: dev.label,
        privacyUrl: INPUT.privacyUrl,
        position: "product_top",
        content,
      },
    ]);
    expect(await due()).toEqual([]);

    // Neu laden: der alte Stand bleibt, auch wenn die App dann nicht antwortet
    expect(await shop.inTenant((tx) => refreshAppBlocks(tx, id))).toBe(1);
    expect(await due()).toHaveLength(1);
    await claim();
    await shop.inTenant((tx) => saveAppBlock(tx, job!.id, { error: "HTTP 500" }));
    expect(await view()).toHaveLength(1);
    expect((await shop.inTenant((tx) => appBlockStatus(tx))).get(id)).toMatchObject({
      shown: 1,
      loaded: 1,
      pending: 0,
      error: "HTTP 500",
    });
    // … aber höchstens eine Woche
    await shop.inTenant((tx) =>
      tx.update(appBlocks).set({ fetchedAt: sql`now() - interval '8 days'` }),
    );
    expect(await view()).toEqual([]);

    await shop.inTenant((tx) =>
      removeCustomAppInstallation(tx, shop.tenant, { id, userId: shop.userId }),
    );
    expect(await shop.inTenant((tx) => tx.select().from(appBlocks))).toEqual([]);
    expect(await shop.inTenant((tx) => setAppBlockPosition(tx, id, "product_top"))).toBe(false);
  });
});
