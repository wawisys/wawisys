import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
  verifyOAuthQueryParams,
} from "@better-auth/oauth-provider";
import { findOAuthClient } from "@wawisys/db";
import { auth } from "./auth";
import { db } from "./db";
import { env } from "./env";

/*
 * OAuth für den claude.ai-Connector (ENTSCHEIDUNGEN.md, Punkt 26, übernommen aus wytboard
 * ADR-008): Metadaten, Fortsetzen nach der Anmeldung und die Angaben der Zustimmungsseite. Der
 * Provider selbst ist Better Auths oauth-provider (auth.ts).
 */

export { hashOAuthToken, MCP_RESOURCE } from "./oauth-resource";
import { MCP_RESOURCE } from "./oauth-resource";

/** RFC 9728: Wo ein Client nachliest, welcher Autorisierungs-Server Tokens für /mcp ausstellt */
export const PROTECTED_RESOURCE_METADATA_URL = new URL(
  "/.well-known/oauth-protected-resource/mcp",
  env.APP_URL,
).toString();

/** Aussteller (Better Auth unter /api/auth) */
export const OAUTH_ISSUER = new URL("/api/auth", env.APP_URL).toString().replace(/\/$/, "");

const cors = { "Access-Control-Allow-Origin": "*" };

/** RFC 8414 / OpenID-Discovery – unter /.well-known an der Wurzel und mit Pfad /api/auth */
export const authServerMetadata = oauthProviderAuthServerMetadata(auth, { headers: cors });
export const openIdConfig = oauthProviderOpenIdConfigMetadata(auth, { headers: cors });

/** RFC 9728: Welcher Autorisierungs-Server stellt Tokens für /mcp aus? */
export function protectedResourceMetadata(): Response {
  return Response.json(
    {
      resource: MCP_RESOURCE,
      authorization_servers: [OAUTH_ISSUER],
      bearer_methods_supported: ["header"],
      scopes_supported: ["openid", "profile", "email", "offline_access"],
      resource_name: "wawisys",
    },
    { headers: { ...cors, "Cache-Control": "public, max-age=3600" } },
  );
}

/** Signaturfelder, die Better Auth an die Anmeldeseite hängt */
const SIGNATURE_PARAMS = ["sig", "exp", "ba_iat", "ba_pl", "ba_param"];

export function toQuery(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  return query;
}

/**
 * Der Provider schickt Abgemeldete mit einer signierten Kopie der Anfrage zur Anmeldeseite. Nach
 * der Anmeldung (Passwort oder Anmeldelink) geht es zurück zum Authorize-Endpunkt. Null, wenn es
 * keine gültige OAuth-Anfrage ist.
 */
export async function oauthResumePath(
  params: Record<string, string | string[] | undefined>,
): Promise<string | null> {
  if (typeof params.sig !== "string" || typeof params.client_id !== "string") return null;
  const query = toQuery(params);
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query.toString(), secret))) return null;
  for (const p of [...SIGNATURE_PARAMS, "fehler"]) query.delete(p);
  return `/api/auth/oauth2/authorize?${query.toString()}`;
}

/**
 * Nur interne Ziele nach der Anmeldung (keine offene Weiterleitung). Backslash und Steuerzeichen
 * sind verboten: Browser lesen „/\evil.com“ und „/\t/evil.com“ als fremden Host.
 */
export function safeNext(next: unknown): string {
  return typeof next === "string" &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !/[\\\u0000-\u001f\u007f]/.test(next)
    ? next
    : "/";
}

// ---------------------------------------------------------------- Vertrauen

/** Weiterleitungs-Hosts der Connectoren von Anthropic (claude.ai, claude.com). Nur https, exakt. */
export const KNOWN_REDIRECT_HOSTS: readonly string[] = ["claude.ai", "claude.com"];
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface RedirectTrust {
  /** Was die Person sieht: Host (bei Loopback mit Port) bzw. Schema bei App-Links */
  host: string;
  /** known: Anthropic · loopback: Programm auf diesem Gerät · unknown: alles andere */
  kind: "known" | "loopback" | "unknown";
}

/**
 * Die Registrierung ist offen (MCP braucht sie) – der Name einer App ist frei wählbar, auch
 * „Claude“. Nicht fälschen lässt sich, wohin der Code geht: die Weiterleitung. Die
 * Zustimmungsseite zeigt deren Host und warnt bei unbekannten.
 */
export function redirectTrust(uri: string | null | undefined): RedirectTrust | null {
  if (!uri) return null;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol === "https:" || url.protocol === "http:") {
    if (!url.hostname) return null;
    if (LOOPBACK_HOSTS.has(url.hostname)) return { host: url.host, kind: "loopback" };
    if (url.protocol === "https:" && !url.port && KNOWN_REDIRECT_HOSTS.includes(url.hostname)) {
      return { host: url.hostname, kind: "known" };
    }
    return { host: url.host, kind: "unknown" };
  }
  // App-Links (cursor://, vscode:// …): Jede App kann ein Schema beanspruchen – nie „bekannt“
  return { host: url.host ? `${url.protocol}//${url.host}` : url.protocol, kind: "unknown" };
}

/** Weiterleitung einer Anfrage, nur wenn die App sie registriert hat; ohne Angabe die einzige */
export function consentRedirectUri(
  requested: string | null,
  registered: readonly string[],
): string | null {
  if (requested) return registered.includes(requested) ? requested : null;
  return registered.length === 1 ? (registered[0] ?? null) : null;
}

/** Name zum Anzeigen: ohne Steuer- und Richtungszeichen, höchstens 60 Zeichen */
export function sanitizeClientName(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const clean = name
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return undefined;
  const chars = Array.from(clean);
  return chars.length > 60 ? `${chars.slice(0, 59).join("").trimEnd()}…` : clean;
}

export interface ConsentClient {
  name: string | null;
  trust: RedirectTrust;
}

/** App einer (signaturgeprüften) Anfrage; null bei unbekannter/deaktivierter App oder Weiterleitung */
export async function consentClient(query: URLSearchParams): Promise<ConsentClient | null> {
  const client = await findOAuthClient(db, query.get("client_id") ?? "");
  if (!client) return null;
  const trust = redirectTrust(consentRedirectUri(query.get("redirect_uri"), client.redirectUris));
  if (!trust) return null;
  return { name: sanitizeClientName(client.name) ?? null, trust };
}

/** Signierte Anfrage der Zustimmungsseite prüfen */
export async function verifiedConsentQuery(raw: string): Promise<URLSearchParams | null> {
  if (!raw || raw.length > 8000) return null;
  const { secret } = await auth.$context;
  return (await verifyOAuthQueryParams(raw, secret)) ? new URLSearchParams(raw) : null;
}
