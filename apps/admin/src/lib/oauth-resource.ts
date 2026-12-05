import { createHash } from "node:crypto";
import { env } from "./env";

/*
 * Grundwerte für OAuth ohne Abhängigkeit von auth.ts (auth.ts braucht sie, lib/oauth.ts braucht
 * auth.ts – so gibt es keinen Kreis).
 */

/** Die eine geschützte Ressource: der MCP-Endpunkt. Tokens anderer Ressourcen gelten dort nicht. */
export const MCP_RESOURCE = new URL("/mcp", env.APP_URL).toString();

/** Tokens liegen nur als SHA-256-Hash in der Datenbank */
export function hashOAuthToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
