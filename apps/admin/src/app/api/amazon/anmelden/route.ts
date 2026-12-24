import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { amazonLoginRedirect } from "@wawisys/db";
import {
  AMAZON_COOKIE_PATH,
  AMAZON_STATE_COOKIE,
  amazonConfig,
  amazonConfigured,
} from "@/lib/amazon";
import { env } from "@/lib/env";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Anmelde-Adresse der Amazon-App (Phase N5): Nach der Zustimmung in Seller Central schickt
 * Amazon den Händler hierher (amazon_callback_uri, amazon_state). Angemeldet und mit Recht
 * settings:write geht es mit dem state der Firma zurück zu Amazon. Kam der Händler aus dem
 * Appstore (ohne Cookie), entsteht der state hier.
 */
export async function GET(request: Request) {
  const back = (hint: string) =>
    NextResponse.redirect(`${env.APP_URL}/einstellungen/marktplaetze?hinweis=${hint}`);
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "settings:write")) return NextResponse.redirect(`${env.APP_URL}/`);
  if (!amazonConfigured()) return back("amazon-nicht-eingerichtet");

  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const [savedState, savedTenant] = (jar.get(AMAZON_STATE_COOKIE)?.value ?? "").split(".");
  let state = savedState && savedTenant === context.tenant.tenantId ? savedState : "";
  if (!state) {
    state = randomBytes(24).toString("base64url");
    jar.set(AMAZON_STATE_COOKIE, `${state}.${context.tenant.tenantId}`, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: AMAZON_COOKIE_PATH,
      maxAge: 600,
    });
  }
  const target = amazonLoginRedirect(amazonConfig(), {
    callbackUri: params.get("amazon_callback_uri") ?? "",
    amazonState: params.get("amazon_state") ?? "",
    state,
  });
  if (!target) return back("amazon-fehler");
  const response = NextResponse.redirect(target);
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}
