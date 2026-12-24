import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ebayExchangeCode, ebayUser, saveMarketplaceConnection, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import {
  EBAY_REDIRECT_PATH,
  EBAY_STATE_COOKIE,
  ebayConfig,
  ebayConfigured,
  forgetEbayToken,
  setupEbayAccount,
} from "@/lib/ebay";
import { env } from "@/lib/env";
import { secretKeys } from "@/lib/secret-box";
import { allowed, getTenantContext } from "@/lib/session";

/**
 * Rückkehr von eBay (Phase N). Die Adresse ist eine Eingabe: Nur mit passendem state aus dem
 * Cookie, angemeldet und mit Recht settings:write in derselben Firma wird der Code eingelöst.
 * Danach: Wer ist verbunden? Richtlinien einschalten, Versandort anlegen.
 */
export async function GET(request: Request) {
  const back = (hint: string) =>
    NextResponse.redirect(`${env.APP_URL}/einstellungen/marktplaetze?hinweis=${hint}`);
  const context = await getTenantContext();
  if (!context) return NextResponse.redirect(`${env.APP_URL}/login`);
  if (!allowed(context, "settings:write")) return NextResponse.redirect(`${env.APP_URL}/`);
  if (!ebayConfigured()) return back("ebay-nicht-eingerichtet");

  const jar = await cookies();
  const saved = jar.get(EBAY_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: EBAY_STATE_COOKIE, path: EBAY_REDIRECT_PATH });
  const params = new URL(request.url).searchParams;
  const [savedState, savedTenant] = saved.split(".");
  const state = params.get("state") ?? "";
  const stateOk =
    Boolean(savedState) &&
    savedState!.length === state.length &&
    timingSafeEqual(Buffer.from(savedState!), Buffer.from(state));
  if (!stateOk || savedTenant !== context.tenant.tenantId) return back("ebay-fehler");
  const code = params.get("code");
  if (!code) return back("ebay-abgebrochen");
  if (code.length > 2000) return back("ebay-fehler");

  const tenantId = context.tenant.tenantId;
  try {
    const config = ebayConfig();
    const tokens = await ebayExchangeCode(config, code);
    if (!tokens.refreshToken) return back("ebay-fehler");
    const account = await ebayUser({ config, token: tokens.accessToken });
    await withTenant(db, tenantId, (tx) =>
      saveMarketplaceConnection(
        tx,
        tenantId,
        {
          channel: "ebay",
          accountId: account.userId,
          accountName: account.username,
          refreshToken: tokens.refreshToken!,
          refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
        },
        secretKeys(),
      ),
    );
    forgetEbayToken(tenantId);
    const problem = await setupEbayAccount(tenantId).catch((error: unknown) =>
      error instanceof Error ? error.message : "Einrichtung fehlgeschlagen",
    );
    return back(problem ? "ebay-verbunden-unvollstaendig" : "ebay-verbunden");
  } catch (error) {
    console.error("eBay verbinden fehlgeschlagen", {
      tenantId,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return back("ebay-fehler");
  }
}
