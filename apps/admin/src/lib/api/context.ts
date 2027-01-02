import {
  APP_TOKEN_PREFIX,
  findApiKeyByHash,
  findAppByToken,
  hashApiKey,
  touchApiKey,
  touchAppInstallation,
  withTenant,
  type ApiScope,
} from "@wawisys/db";
import { db } from "../db";
import { takeToken } from "@wawisys/db";
import { API_PLAN_MESSAGE, limitsOf } from "../plan";

/*
 * Öffentliche REST-API /api/v1: Anmeldung mit API-Schlüssel (Authorization: Bearer wws_…) oder dem
 * Zugang einer eigenen App (wwa_…, Sprint F1), Berechtigungen je Schlüssel, Limit je Schlüssel. Jede Anfrage läuft im Tenant des Schlüssels –
 * RLS sorgt dafür, dass ein Schlüssel nie Daten eines anderen Tenants sieht.
 */

export interface ApiContext {
  tenantId: string;
  /** Kennung des Schlüssels bzw. der App-Verbindung */
  keyId: string;
  scopes: string[];
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  return Response.json({ error: { code, message, ...(details ? { details } : {}) } }, { status });
}

export function apiJson(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Schlüssel prüfen, Berechtigung prüfen, Limit zählen. Gibt den Kontext oder eine Fehlerantwort. */
export async function authenticate(
  request: Request,
  scope: ApiScope,
): Promise<ApiContext | Response> {
  const header = request.headers.get("authorization") ?? "";
  const key = /^Bearer\s+(ww[sa]_[A-Za-z0-9_-]{1,200})$/.exec(header)?.[1];
  if (!key)
    return apiError(401, "unauthorized", "API-Schlüssel fehlt (Authorization: Bearer wws_…).");
  const isApp = key.startsWith(APP_TOKEN_PREFIX);
  const found = isApp ? await findAppByToken(db, key) : await findApiKeyByHash(db, hashApiKey(key));
  if (!found)
    return apiError(
      401,
      "unauthorized",
      isApp ? "Die App ist nicht mehr verbunden." : "API-Schlüssel ungültig oder widerrufen.",
    );
  if (!(await limitsOf(found.tenantId)).limits.api) {
    return apiError(403, "plan_required", API_PLAN_MESSAGE);
  }
  if (!found.scopes.includes(scope)) {
    return apiError(
      403,
      "forbidden",
      `${isApp ? "Der App" : "Dem Schlüssel"} fehlt die Berechtigung „${scope}“.`,
    );
  }
  const allowed = takeToken(found.id);
  if (allowed !== true) {
    return new Response(
      JSON.stringify({ error: { code: "rate_limited", message: "Zu viele Anfragen." } }),
      {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": String(allowed) },
      },
    );
  }
  await withTenant(db, found.tenantId, (tx) =>
    isApp ? touchAppInstallation(tx, found.id) : touchApiKey(tx, found.id),
  );
  return { tenantId: found.tenantId, keyId: found.id, scopes: found.scopes };
}

/** JSON-Body lesen; null bei ungültigem JSON */
export async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** limit (1–100, Standard 50) und offset aus der Query */
export function paging(url: URL): { limit: number; offset: number } {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50) || 50, 1), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0);
  return { limit, offset };
}
