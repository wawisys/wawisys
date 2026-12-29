import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ottoAuthorizeUrl } from "@wawisys/db";
import { env } from "@/lib/env";
import { OTTO_COOKIE_PATH, OTTO_STATE_COOKIE, ottoConfig, ottoConfigured } from "@/lib/otto";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Post-Installation-Redirect der OTTO-App (Phase N8): Nach der Installation in OTTO Partner
 * Connect kommt der Händler hierher. Angemeldet und mit Recht settings:write geht es weiter zur
 * Anmeldung bei OTTO (Authorization Code) – mit dem state aus dem Cookie. Kam der Händler direkt
 * aus OTTO Partner Connect (ohne Cookie), entsteht der state hier.
 */
export async function GET() {
  const back = (hint: string) =>
    NextResponse.redirect(`${env.APP_URL}/einstellungen/marktplaetze?hinweis=${hint}`);
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "settings:write")) return NextResponse.redirect(`${env.APP_URL}/`);
  if (!ottoConfigured()) return back("otto-nicht-eingerichtet");

  const jar = await cookies();
  const [savedState, savedTenant] = (jar.get(OTTO_STATE_COOKIE)?.value ?? "").split(".");
  let state = savedState && savedTenant === context.tenant.tenantId ? savedState : "";
  if (!state) {
    state = randomBytes(24).toString("base64url");
    jar.set(OTTO_STATE_COOKIE, `${state}.${context.tenant.tenantId}`, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: OTTO_COOKIE_PATH,
      maxAge: 600,
    });
  }
  const response = NextResponse.redirect(ottoAuthorizeUrl(ottoConfig(), state));
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}
