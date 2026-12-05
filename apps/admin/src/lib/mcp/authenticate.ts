import {
  findApiKeyByHash,
  findOAuthActor,
  hashApiKey,
  permissionsOf,
  permissionsOfScopes,
  touchApiKey,
  withTenant,
} from "@wawisys/db";
import { db } from "../db";
import { hashOAuthToken, MCP_RESOURCE } from "../oauth-resource";
import type { McpActor } from "./tools";

/** Bearer-Token aus dem Authorization-Header (nur dort, nie aus der URL) */
export function bearerToken(header: string | null): string | null {
  return /^Bearer\s+([A-Za-z0-9._~+/=-]{16,512})$/i.exec(header ?? "")?.[1] ?? null;
}

/**
 * Token → Tenant und Rechte. `wws_…` sind API-Schlüssel (Einstellungen → API-Schlüssel) mit den Rechten
 * ihrer Scopes; alles andere ist ein OAuth-Token des claude.ai-Connectors für genau /mcp. Dort
 * gelten die Rechte der Rolle in der gewählten Firma, bei jeder Anfrage neu gelesen – wer aus
 * dem Team entfernt wird oder eine andere Rolle bekommt, ist sofort betroffen.
 */
export async function authenticateMcp(request: Request): Promise<McpActor | null> {
  const raw = bearerToken(request.headers.get("authorization"));
  if (!raw) return null;
  if (raw.startsWith("wws_")) {
    const key = await findApiKeyByHash(db, hashApiKey(raw));
    if (!key) return null;
    await withTenant(db, key.tenantId, (tx) => touchApiKey(tx, key.id));
    return {
      tenantId: key.tenantId,
      tokenId: `api:${key.id}`,
      permissions: permissionsOfScopes(key.scopes),
    };
  }
  const actor = await findOAuthActor(db, hashOAuthToken(raw), MCP_RESOURCE);
  if (!actor) return null;
  return {
    tenantId: actor.tenantId,
    tokenId: `oauth:${actor.tokenId}`,
    permissions: permissionsOf(actor.role),
  };
}
