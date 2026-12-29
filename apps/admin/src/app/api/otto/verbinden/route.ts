import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ottoExchangeCode,
  ottoInstallation,
  ottoPartnerIdFromToken,
  saveMarketplaceConnection,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import {
  forgetOttoToken,
  OTTO_COOKIE_PATH,
  OTTO_STATE_COOKIE,
  ottoConfig,
  ottoConfigured,
} from "@/lib/otto";
import { secretKeys } from "@/lib/secret-box";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Authorization Callback der OTTO-App (Phase N8). Die Adresse ist eine Eingabe: Nur mit passendem
 * state aus dem Cookie, angemeldet und mit Recht settings:write in derselben Firma wird der Code
 * eingelöst. Danach holt wawisys die Installations-ID – mit ihr gibt es später jedes Token.
 */
export async function GET(request: Request) {
  const back = (hint: string) => {
    const response = NextResponse.redirect(
      `${env.APP_URL}/einstellungen/marktplaetze?hinweis=${hint}`,
    );
    response.headers.set("referrer-policy", "no-referrer");
    return response;
  };
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "settings:write")) return NextResponse.redirect(`${env.APP_URL}/`);
  if (!ottoConfigured()) return back("otto-nicht-eingerichtet");

  const jar = await cookies();
  const saved = jar.get(OTTO_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: OTTO_STATE_COOKIE, path: OTTO_COOKIE_PATH });
  const params = new URL(request.url).searchParams;
  const [savedState, savedTenant] = saved.split(".");
  const state = params.get("state") ?? "";
  const stateOk =
    Boolean(savedState) &&
    savedState!.length === state.length &&
    timingSafeEqual(Buffer.from(savedState!), Buffer.from(state));
  if (!stateOk || savedTenant !== context.tenant.tenantId) return back("otto-fehler");
  const code = params.get("code");
  if (!code) return back("otto-abgebrochen");
  if (code.length > 4000) return back("otto-fehler");

  const tenantId = context.tenant.tenantId;
  try {
    const config = ottoConfig();
    const user = await ottoExchangeCode(config, code);
    const installationId = await ottoInstallation(config, user.accessToken);
    const partnerId = ottoPartnerIdFromToken(user.accessToken);
    await withTenant(db, tenantId, (tx) =>
      saveMarketplaceConnection(
        tx,
        tenantId,
        {
          channel: "otto",
          // Partner-ID bleibt bei einer neuen Installation gleich – die Angebote auch
          accountId: partnerId || installationId,
          accountName: partnerId ? `Partner ${partnerId}` : "OTTO-Partner",
          refreshToken: installationId,
        },
        secretKeys(),
      ),
    );
    forgetOttoToken(tenantId);
    return back("otto-verbunden");
  } catch (error) {
    console.error("OTTO verbinden fehlgeschlagen", {
      tenantId,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return back(
      error instanceof Error && error.message.includes("Installation")
        ? "otto-nicht-installiert"
        : "otto-fehler",
    );
  }
}
