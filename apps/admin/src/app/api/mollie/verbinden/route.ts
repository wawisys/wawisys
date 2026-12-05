import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { MollieAuthError, mollieTokenRequest, saveMollieOAuth, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { secretKeys } from "@/lib/secret-box";
import {
  MOLLIE_REDIRECT_PATH,
  MOLLIE_STATE_COOKIE,
  mollieCanReceivePayments,
  mollieGet,
  mollieOAuthConfig,
} from "@/lib/mollie";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Rückkehr von Mollie Connect (ENTSCHEIDUNGEN.md, Punkt 44). Die Adresse ist eine Eingabe: Nur
 * mit passendem state aus dem Cookie, angemeldet und mit Recht payments:write in derselben Firma
 * wird der Code eingelöst. Danach Profil, Name und Freischaltung bei Mollie abfragen.
 */
export async function GET(request: Request) {
  const back = (hint: string) =>
    NextResponse.redirect(`${env.APP_URL}/einstellungen/zahlung?hinweis=${hint}`);
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "payments:write")) return NextResponse.redirect(`${env.APP_URL}/`);

  const jar = await cookies();
  const saved = jar.get(MOLLIE_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: MOLLIE_STATE_COOKIE, path: MOLLIE_REDIRECT_PATH });
  const params = new URL(request.url).searchParams;
  const [savedState, savedTenant] = saved.split(".");
  const state = params.get("state") ?? "";
  const stateOk =
    Boolean(savedState) &&
    savedState!.length === state.length &&
    timingSafeEqual(Buffer.from(savedState!), Buffer.from(state));
  if (!stateOk || savedTenant !== context.tenant.tenantId) return back("mollie-fehler");
  if (params.get("error")) return back("mollie-abgebrochen");
  const code = params.get("code");
  if (!code || code.length > 200) return back("mollie-fehler");

  try {
    const tokens = await mollieTokenRequest(mollieOAuthConfig(), {
      grant_type: "authorization_code",
      code,
      redirect_uri: `${env.APP_URL}${MOLLIE_REDIRECT_PATH}`,
    });
    if (!tokens.refreshToken)
      throw new MollieAuthError("Mollie hat kein Erneuerungs-Token geschickt.");
    const profiles = await mollieGet<{
      _embedded?: { profiles?: { id: string; status?: string; name?: string }[] };
    }>(tokens.accessToken, "/profiles?limit=50");
    const profile = profiles?._embedded?.profiles?.find((p) => p.status !== "blocked");
    if (!profile) return back("mollie-kein-profil");
    const organization = await mollieGet<{ name?: string }>(
      tokens.accessToken,
      "/organizations/me",
    );
    const liveReady = (await mollieCanReceivePayments(tokens.accessToken)) ?? false;
    await withTenant(db, context.tenant.tenantId, (tx) =>
      saveMollieOAuth(
        tx,
        context.tenant.tenantId,
        {
          refreshToken: tokens.refreshToken!,
          accessToken: tokens.accessToken,
          expiresIn: tokens.expiresIn,
          profileId: profile.id,
          accountName: organization?.name ?? profile.name ?? null,
          liveReady,
          scope: tokens.scope,
        },
        secretKeys(),
      ),
    );
    return back("mollie-verbunden");
  } catch (error) {
    console.error("Mollie Connect fehlgeschlagen", {
      tenantId: context.tenant.tenantId,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return back("mollie-fehler");
  }
}
