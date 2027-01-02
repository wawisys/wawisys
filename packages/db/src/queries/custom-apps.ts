import { and, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { ApiScope } from "../api-keys.js";
import type { Executor, Tx } from "../client.js";
import {
  APP_CODE_SECONDS,
  customAppProblem,
  hashAppSecret,
  installationEvents,
  isAppScope,
  newAppCode,
  newAppToken,
  newClientId,
  newClientSecret,
  pkceMatches,
  type CustomAppInput,
} from "../custom-app-rules.js";
import { scopesWithinRole, type Role } from "../roles.js";
import {
  appBlocks,
  customAppInstallations,
  customApps,
  webhookEndpoints,
} from "../schema/index.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Eigene Apps (Sprint F1). Entwickler: anlegen, ändern, neues Geheimnis, löschen. Kunde: zustimmen,
 * ansehen, entfernen. App: Code gegen Zugang tauschen. Ohne anderen Hinweis erwarten alle
 * Funktionen withTenant der jeweils handelnden Firma.
 */

export class CustomAppError extends Error {}

export type CustomApp = typeof customApps.$inferSelect;
export type CustomAppInstallation = typeof customAppInstallations.$inferSelect;

export const MAX_CUSTOM_APPS = 20;

// ---------------------------------------------------------------- Entwickler

export async function listCustomApps(tx: Tx): Promise<CustomApp[]> {
  return tx.select().from(customApps).orderBy(desc(customApps.createdAt));
}

export async function getCustomApp(tx: Tx, id: string): Promise<CustomApp | null> {
  const [row] = await tx.select().from(customApps).where(eq(customApps.id, id));
  return row ?? null;
}

/** Anlegen; das Geheimnis gibt es nur in dieser Antwort. Wirft CustomAppError. */
export async function createCustomApp(
  tx: Tx,
  tenantId: string,
  userId: string,
  input: CustomAppInput,
): Promise<{ id: string; clientId: string; secret: string }> {
  const problem = customAppProblem(input);
  if (problem) throw new CustomAppError(problem);
  if ((await listCustomApps(tx)).length >= MAX_CUSTOM_APPS)
    throw new CustomAppError(`Höchstens ${MAX_CUSTOM_APPS} eigene Apps je Firma.`);
  const secret = newClientSecret();
  const clientId = newClientId();
  const [row] = await tx
    .insert(customApps)
    .values({ tenantId, clientId, secretHash: secret.hash, createdBy: userId, ...input })
    .returning({ id: customApps.id });
  return { id: row!.id, clientId, secret: secret.value };
}

/** Angaben ändern. Bestehende Verbindungen behalten, wozu der Kunde zugestimmt hat. */
export async function updateCustomApp(tx: Tx, id: string, input: CustomAppInput): Promise<void> {
  const problem = customAppProblem(input);
  if (problem) throw new CustomAppError(problem);
  const rows = await tx
    .update(customApps)
    .set(input)
    .where(eq(customApps.id, id))
    .returning({ id: customApps.id });
  if (rows.length === 0) throw new CustomAppError("Diese App gibt es nicht mehr.");
}

/** Neues Client-Geheimnis; das alte gilt sofort nicht mehr, verbundene Firmen bleiben verbunden */
export async function rotateCustomAppSecret(tx: Tx, id: string): Promise<string> {
  const secret = newClientSecret();
  const rows = await tx
    .update(customApps)
    .set({ secretHash: secret.hash })
    .where(eq(customApps.id, id))
    .returning({ id: customApps.id });
  if (rows.length === 0) throw new CustomAppError("Diese App gibt es nicht mehr.");
  return secret.value;
}

/** Löschen beendet auch den Zugang beim Kunden (Trigger close_custom_app) */
export async function deleteCustomApp(tx: Tx, id: string): Promise<void> {
  await tx.delete(customApps).where(eq(customApps.id, id));
}

/** Verbundene Firmen der eigenen Apps: nur Name und ob der Zugang abgeholt ist */
export async function customAppConnections(
  tx: Tx,
): Promise<{ appId: string; company: string; connected: boolean }[]> {
  const rows = await tx.execute<{ app_id: string; company: string; connected: boolean }>(
    sql`select * from custom_app_connections()`,
  );
  return rows.map((r) => ({ appId: r.app_id, company: r.company, connected: r.connected }));
}

// ---------------------------------------------------------------- Kunde

export interface InstallableApp {
  id: string;
  name: string;
  developerName: string;
  redirectUrl: string;
  privacyUrl: string | null;
  scopes: ApiScope[];
  webhookUrl: string | null;
  webhookEvents: string[];
  /** Seite der App in der Verwaltung (F2) */
  pageUrl: string | null;
  /** Block auf der Artikelseite (F3) */
  blockUrl: string | null;
  /** App der eigenen Firma (zum Testen) */
  own: boolean;
  /** false = schon mit einer anderen Firma verbunden */
  available: boolean;
}

/** App zur Client-ID des Installationslinks, über Firmengrenzen (SECURITY DEFINER) */
export async function findInstallableApp(tx: Tx, clientId: string): Promise<InstallableApp | null> {
  const [r] = await tx.execute<{
    id: string;
    name: string;
    developer_name: string;
    redirect_url: string;
    privacy_url: string | null;
    scopes: string[];
    webhook_url: string | null;
    webhook_events: string[];
    page_url: string | null;
    block_url: string | null;
    own: boolean;
    available: boolean;
  }>(sql`select * from custom_app_by_client(${clientId})`);
  return r
    ? {
        id: r.id,
        name: r.name,
        developerName: r.developer_name,
        redirectUrl: r.redirect_url,
        privacyUrl: r.privacy_url,
        scopes: r.scopes.filter(isAppScope),
        webhookUrl: r.webhook_url,
        webhookEvents: r.webhook_events,
        pageUrl: r.page_url,
        blockUrl: r.block_url,
        own: r.own,
        available: r.available,
      }
    : null;
}

/**
 * Zustimmen: hält die Rechte fest und gibt den Code für die App zurück (5 Minuten, einmalig).
 * `seenScopes` sind die Rechte, die die Person gesehen hat – hat der Entwickler sie inzwischen
 * geändert, muss sie neu zustimmen. Nie mehr Rechte als die eigene Rolle. Wirft CustomAppError.
 */
export async function approveCustomApp(
  tx: Tx,
  tenantId: string,
  input: {
    clientId: string;
    userId: string;
    role: Role;
    seenScopes: string[];
    codeChallenge: string | null;
  },
): Promise<{ app: InstallableApp; code: string }> {
  const app = await findInstallableApp(tx, input.clientId);
  if (!app) throw new CustomAppError("Diese App gibt es nicht.");
  if ([...app.scopes].sort().join() !== [...input.seenScopes].sort().join())
    throw new CustomAppError("Die App hat ihre Rechte geändert. Bitte die Seite neu laden.");
  if (scopesWithinRole(app.scopes, input.role).length !== app.scopes.length)
    throw new CustomAppError("Die App verlangt Rechte, die du selbst nicht hast.");
  const [claim] = await tx.execute<{ ok: boolean }>(
    sql`select claim_custom_app(${app.id}::uuid) as ok`,
  );
  if (!claim?.ok)
    throw new CustomAppError("Diese App ist schon mit einer anderen Firma verbunden.");
  const code = newAppCode();
  const values = {
    appName: app.name,
    developerName: app.developerName,
    redirectUrl: app.redirectUrl,
    privacyUrl: app.privacyUrl,
    scopes: app.scopes,
    webhookUrl: app.webhookUrl,
    webhookEvents: app.webhookEvents,
    pageUrl: app.pageUrl,
    blockUrl: app.blockUrl,
    codeHash: code.hash,
    codeExpiresAt: sql`now() + make_interval(secs => ${APP_CODE_SECONDS})`,
    codeChallenge: input.codeChallenge,
    installedBy: input.userId,
  };
  await tx
    .insert(customAppInstallations)
    .values({ tenantId, appId: app.id, ...values })
    .onConflictDoUpdate({
      target: [customAppInstallations.tenantId, customAppInstallations.appId],
      targetWhere: isNull(customAppInstallations.removedAt),
      set: { ...values, installedAt: sql`now()` },
    });
  return { app, code: code.value };
}

/** Verbundene und entfernte Apps dieser Firma, aktive zuerst */
export async function listCustomAppInstallations(tx: Tx): Promise<CustomAppInstallation[]> {
  return tx
    .select()
    .from(customAppInstallations)
    .orderBy(
      sql`${customAppInstallations.removedAt} desc nulls first`,
      desc(customAppInstallations.installedAt),
    )
    .limit(50);
}

/**
 * Entfernen: Der Zugang endet sofort. Die App bekommt noch „app.uninstalled“, damit sie die Daten
 * löscht; ihr Ziel verschwindet nach dieser Meldung (Worker, deliverWebhook).
 */
export async function removeCustomAppInstallation(
  tx: Tx,
  tenantId: string,
  input: { id: string; userId: string },
): Promise<boolean> {
  const [row] = await tx
    .update(customAppInstallations)
    .set({
      removedAt: sql`now()`,
      removedBy: input.userId,
      tokenHash: null,
      codeHash: null,
      sessionSecretEncrypted: null,
    })
    .where(and(eq(customAppInstallations.id, input.id), isNull(customAppInstallations.removedAt)))
    .returning({ id: customAppInstallations.id });
  if (!row) return false;
  await tx.delete(appBlocks).where(eq(appBlocks.installationId, row.id));
  await enqueueEvent(
    tx,
    tenantId,
    "app.uninstalled",
    { installation_id: row.id, tenant_id: tenantId },
    { installationId: row.id },
  );
  // Nichts Neues mehr melden, nur das Entfernen zustellen
  await tx
    .update(webhookEndpoints)
    .set({ events: [] })
    .where(eq(webhookEndpoints.customAppInstallationId, row.id));
  return true;
}

// ---------------------------------------------------------------- App-Seite (Sprint F2)

export interface CustomAppPage {
  installationId: string;
  clientId: string;
  name: string;
  developerName: string;
  url: string;
  sessionSecretEncrypted: string;
}

/**
 * Verbundene Apps mit eigener Seite, die diese Rolle öffnen darf: nur mit allen Rechten der App,
 * sonst zeigte sie Daten, die der Person selbst verschlossen sind. Apps gesperrter Entwickler
 * fehlen (SECURITY DEFINER custom_app_pages).
 */
export async function customAppPages(tx: Tx, role: Role): Promise<CustomAppPage[]> {
  const rows = await tx.execute<{
    id: string;
    client_id: string;
    app_name: string;
    developer_name: string;
    page_url: string;
    session_secret_encrypted: string;
    scopes: string[];
  }>(sql`select * from custom_app_pages()`);
  return rows
    .filter((r) => {
      const scopes = r.scopes.filter(isAppScope);
      return scopesWithinRole(scopes, role).length === r.scopes.length;
    })
    .map((r) => ({
      installationId: r.id,
      clientId: r.client_id,
      name: r.app_name,
      developerName: r.developer_name,
      url: r.page_url,
      sessionSecretEncrypted: r.session_secret_encrypted,
    }));
}

// ---------------------------------------------------------------- App

/** Installation zu Client-ID, Geheimnis und Code (SECURITY DEFINER, ohne Firma im Kontext) */
export async function findInstallationByCode(
  db: Executor,
  input: { clientId: string; secret: string; code: string },
): Promise<{ id: string; tenantId: string } | null> {
  const [row] = await db.execute<{ installation_id: string; tenant_id: string }>(
    sql`select * from custom_app_by_code(${input.clientId}, ${hashAppSecret(input.secret)}, ${hashAppSecret(input.code)})`,
  );
  return row ? { id: row.installation_id, tenantId: row.tenant_id } : null;
}

export interface AppAccess {
  token: string;
  scopes: string[];
  installationId: string;
}

/**
 * Code einlösen (withTenant des Kunden): neuer Zugang, der vorige endet; das Webhook-Ziel der App
 * wird ersetzt. Ein Code gilt einmal – von zwei gleichzeitigen Aufrufen gewinnt einer. null bei
 * verbrauchtem oder falschem Code. `sealedWebhookSecret` und `sealedSessionSecret` sind die
 * verschlüsselten Geheimnisse für Webhooks und App-Seite.
 */
export async function redeemAppCode(
  tx: Tx,
  tenantId: string,
  input: {
    installationId: string;
    code: string;
    codeVerifier: string | null;
    redirectUri: string | null;
    sealedWebhookSecret: string;
    sealedSessionSecret: string;
  },
): Promise<(AppAccess & { webhook: boolean; session: boolean }) | null> {
  const [found] = await tx
    .select()
    .from(customAppInstallations)
    .where(
      and(
        eq(customAppInstallations.id, input.installationId),
        eq(customAppInstallations.codeHash, hashAppSecret(input.code)),
        isNull(customAppInstallations.removedAt),
        sql`${customAppInstallations.codeExpiresAt} > now()`,
      ),
    )
    .for("update");
  if (!found) return null;
  if (!pkceMatches(found.codeChallenge, input.codeVerifier)) return null;
  if (input.redirectUri !== null && input.redirectUri !== found.redirectUrl) return null;
  const token = newAppToken();
  const session = Boolean(found.pageUrl || found.blockUrl);
  await tx
    .update(customAppInstallations)
    .set({
      tokenHash: token.hash,
      codeHash: null,
      codeExpiresAt: null,
      codeChallenge: null,
      connectedAt: sql`now()`,
      sessionSecretEncrypted: session ? input.sealedSessionSecret : null,
    })
    .where(eq(customAppInstallations.id, found.id));
  await tx.delete(webhookEndpoints).where(eq(webhookEndpoints.customAppInstallationId, found.id));
  // Die App kann sich geändert haben: gespeicherte Blöcke neu holen
  await tx.delete(appBlocks).where(eq(appBlocks.installationId, found.id));
  if (found.webhookUrl)
    await tx.insert(webhookEndpoints).values({
      tenantId,
      url: found.webhookUrl,
      events: installationEvents(found.webhookEvents, found.scopes),
      secretEncrypted: input.sealedWebhookSecret,
      customAppInstallationId: found.id,
    });
  return {
    token: token.value,
    scopes: found.scopes,
    installationId: found.id,
    webhook: Boolean(found.webhookUrl),
    session,
  };
}

/** Zugang einer App → Firma und Rechte (SECURITY DEFINER) */
export async function findAppByToken(
  db: Executor,
  token: string,
): Promise<{ id: string; tenantId: string; scopes: string[] } | null> {
  const [row] = await db.execute<{ id: string; tenant_id: string; scopes: string[] }>(
    sql`select * from custom_app_by_token(${hashAppSecret(token)})`,
  );
  return row
    ? { id: row.id, tenantId: row.tenant_id, scopes: row.scopes.filter(isAppScope) }
    : null;
}

/** „Zuletzt benutzt“ – höchstens einmal pro Minute */
export async function touchAppInstallation(tx: Tx, id: string): Promise<void> {
  const last = customAppInstallations.lastUsedAt;
  await tx
    .update(customAppInstallations)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(customAppInstallations.id, id),
        isNotNull(customAppInstallations.tokenHash),
        or(isNull(last), lt(last, sql`now() - interval '1 minute'`)),
      ),
    );
}
