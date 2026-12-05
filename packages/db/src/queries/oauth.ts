import { and, eq, sql } from "drizzle-orm";
import type { Role } from "../roles.js";
import type { Executor, Tx } from "../client.js";
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  oauthTenant,
  user,
} from "../schema/index.js";

/* Claude-Connector (OAuth): Firma je Person und App, Prüfung der Tokens, Verbindungen trennen. */

export interface OAuthActor {
  tokenId: string;
  tenantId: string;
  role: Role;
}

/** Access-Token (SHA-256-Hash) → Firma und Rolle (SECURITY DEFINER, über Firmengrenzen) */
export async function findOAuthActor(
  db: Executor,
  tokenHash: string,
  resource: string,
): Promise<OAuthActor | null> {
  const rows = await db.execute<{ token_id: string; tenant_id: string; role: Role }>(
    sql`select * from mcp_oauth_actor(${tokenHash}, ${resource})`,
  );
  const row = rows[0];
  return row ? { tokenId: row.token_id, tenantId: row.tenant_id, role: row.role } : null;
}

export async function findOAuthClient(
  db: Executor,
  clientId: string,
): Promise<{ name: string | null; redirectUris: string[] } | null> {
  const [row] = await db
    .select({
      name: oauthClient.name,
      redirectUris: oauthClient.redirectUris,
      disabled: oauthClient.disabled,
    })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId));
  return row && !row.disabled ? { name: row.name, redirectUris: row.redirectUris } : null;
}

/** Zustimmungsseite: in welcher Firma die App für diese Person handelt (withTenant der Firma) */
export async function setOAuthTenant(
  tx: Tx,
  input: { userId: string; clientId: string; tenantId: string },
): Promise<void> {
  await tx
    .insert(oauthTenant)
    .values(input)
    .onConflictDoUpdate({
      target: [oauthTenant.userId, oauthTenant.clientId],
      set: { tenantId: input.tenantId },
    });
}

export interface OAuthConnection {
  clientId: string;
  name: string | null;
  userId: string;
  userEmail: string;
  createdAt: Date;
}

/** Verbundene Apps dieser Firma (withTenant) */
export async function listOAuthConnections(tx: Tx): Promise<OAuthConnection[]> {
  return tx
    .select({
      clientId: oauthTenant.clientId,
      name: oauthClient.name,
      userId: oauthTenant.userId,
      userEmail: user.email,
      createdAt: oauthTenant.createdAt,
    })
    .from(oauthTenant)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthTenant.clientId))
    .innerJoin(user, eq(user.id, oauthTenant.userId));
}

/**
 * Verbindung trennen: Zuordnung, Zustimmung und alle Tokens dieser App für diese Person. Claude
 * muss sich danach neu anmelden. Nur innerhalb der eigenen Firma (withTenant).
 */
export async function revokeOAuthConnection(
  tx: Tx,
  input: { userId: string; clientId: string },
): Promise<boolean> {
  const removed = await tx
    .delete(oauthTenant)
    .where(and(eq(oauthTenant.userId, input.userId), eq(oauthTenant.clientId, input.clientId)))
    .returning();
  if (removed.length === 0) return false;
  const match = (t: typeof oauthAccessToken | typeof oauthRefreshToken) =>
    and(eq(t.userId, input.userId), eq(t.clientId, input.clientId));
  await tx.delete(oauthAccessToken).where(match(oauthAccessToken));
  await tx.delete(oauthRefreshToken).where(match(oauthRefreshToken));
  await tx
    .delete(oauthConsent)
    .where(and(eq(oauthConsent.userId, input.userId), eq(oauthConsent.clientId, input.clientId)));
  return true;
}
