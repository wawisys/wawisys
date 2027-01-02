import { z } from "zod";
import {
  clientIp,
  findInstallationByCode,
  redeemAppCode,
  schema,
  takeToken,
  withTenant,
} from "@wawisys/db";
import { newSessionSecret } from "@/lib/app-session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { seal } from "@/lib/secret-box";
import { newWebhookSecret } from "@/lib/webhooks/sign";

/*
 * Token-Endpunkt für eigene Apps (Sprint F1, docs/EIGENE-APPS.md): tauscht den Code aus der
 * Zustimmung gegen den Zugang zur REST-API (OAuth 2, authorization_code mit Client-Geheimnis, auf
 * Wunsch PKCE S256). Der Zugang gilt, bis die Firma die App entfernt. Fehler nach RFC 6749, ohne
 * Auskunft, was genau nicht stimmte.
 */

const text = z.string().min(1).max(500);
const bodySchema = z.object({
  grant_type: z.literal("authorization_code"),
  client_id: text,
  client_secret: text,
  code: text,
  redirect_uri: text.optional(),
  code_verifier: z.string().min(43).max(128).optional(),
});

const headers = { "Cache-Control": "no-store" };
const fail = (status: number, error: string, description: string, extra = {}) =>
  Response.json(
    { error, error_description: description },
    { status, headers: { ...headers, ...extra } },
  );

/** Formular (RFC 6749) oder JSON; Client-Daten auch per Basic-Anmeldung */
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text();
  if (raw.length > 10_000) return null;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = request.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(raw)
      : Object.fromEntries(new URLSearchParams(raw));
    if (typeof parsed !== "object" || parsed === null) return null;
    body = { ...parsed };
    const basic = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(request.headers.get("authorization") ?? "");
    if (basic) {
      const [id, ...secret] = Buffer.from(basic[1]!, "base64").toString("utf8").split(":");
      body.client_id = decodeURIComponent(id ?? "");
      body.client_secret = decodeURIComponent(secret.join(":"));
    }
  } catch {
    return null;
  }
  return body;
}

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-real-ip"));
  const free = takeToken(`app-token:${ip ?? "unbekannt"}`, 30);
  if (free !== true)
    return fail(429, "temporarily_unavailable", "Zu viele Anfragen.", {
      "Retry-After": String(free),
    });
  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success)
    return fail(400, "invalid_request", "Angaben fehlen oder sind ungültig (docs/EIGENE-APPS.md).");
  const b = parsed.data;
  const invalid = () =>
    fail(400, "invalid_grant", "Client-Daten oder Code ungültig, abgelaufen oder schon benutzt.");
  const found = await findInstallationByCode(db, {
    clientId: b.client_id,
    secret: b.client_secret,
    code: b.code,
  });
  if (!found) return invalid();
  const webhookSecret = newWebhookSecret();
  const sessionSecret = newSessionSecret();
  const result = await withTenant(db, found.tenantId, async (tx) => {
    const access = await redeemAppCode(tx, found.tenantId, {
      installationId: found.id,
      code: b.code,
      codeVerifier: b.code_verifier ?? null,
      redirectUri: b.redirect_uri ?? null,
      sealedWebhookSecret: seal(
        webhookSecret,
        "webhook_endpoints.secret_encrypted",
        found.tenantId,
      ),
      sealedSessionSecret: seal(
        sessionSecret,
        "custom_app_installations.session_secret_encrypted",
        found.tenantId,
      ),
    });
    if (!access) return null;
    const [tenant] = await tx.select({ name: schema.tenants.name }).from(schema.tenants);
    return { ...access, company: tenant?.name ?? "" };
  });
  if (!result) return invalid();
  return Response.json(
    {
      access_token: result.token,
      token_type: "Bearer",
      scope: result.scopes.join(" "),
      installation_id: result.installationId,
      tenant: { id: found.tenantId, name: result.company },
      api_url: new URL("/api/v1", env.APP_URL).toString(),
      ...(result.webhook ? { webhook_secret: webhookSecret } : {}),
      ...(result.session ? { session_secret: sessionSecret } : {}),
    },
    { headers },
  );
}
