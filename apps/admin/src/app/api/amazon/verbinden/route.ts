import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  amazonExchangeCode,
  amazonSeller,
  saveMarketplaceConnection,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import {
  AMAZON_COOKIE_PATH,
  AMAZON_STATE_COOKIE,
  amazonConfig,
  amazonConfigured,
  forgetAmazonToken,
} from "@/lib/amazon";
import { env } from "@/lib/env";
import { secretKeys } from "@/lib/secret-box";
import { allowed, getTenantContext } from "@/lib/session";

/** Amazon verlangt, die Freigabe einmal im Jahr zu erneuern */
const AUTHORIZATION_SECONDS = 365 * 24 * 60 * 60;

/**
 * Rücksprung-Adresse der Amazon-App (Phase N5). Die Adresse ist eine Eingabe: Nur mit passendem
 * state aus dem Cookie, angemeldet und mit Recht settings:write in derselben Firma wird der Code
 * eingelöst (er gilt 5 Minuten). Danach: Verkauft das Konto auf Amazon.de?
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
  if (!amazonConfigured()) return back("amazon-nicht-eingerichtet");

  const jar = await cookies();
  const saved = jar.get(AMAZON_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: AMAZON_STATE_COOKIE, path: AMAZON_COOKIE_PATH });
  const params = new URL(request.url).searchParams;
  const [savedState, savedTenant] = saved.split(".");
  const state = params.get("state") ?? "";
  const stateOk =
    Boolean(savedState) &&
    savedState!.length === state.length &&
    timingSafeEqual(Buffer.from(savedState!), Buffer.from(state));
  if (!stateOk || savedTenant !== context.tenant.tenantId) return back("amazon-fehler");
  const code = params.get("spapi_oauth_code");
  const sellerId = params.get("selling_partner_id") ?? "";
  if (!code) return back("amazon-abgebrochen");
  if (code.length > 2000 || !/^[A-Z0-9]{8,20}$/.test(sellerId)) return back("amazon-fehler");

  const tenantId = context.tenant.tenantId;
  try {
    const config = amazonConfig();
    const tokens = await amazonExchangeCode(config, code);
    if (!tokens.refreshToken) return back("amazon-fehler");
    const seller = await amazonSeller({ config, token: tokens.accessToken });
    await withTenant(db, tenantId, (tx) =>
      saveMarketplaceConnection(
        tx,
        tenantId,
        {
          channel: "amazon",
          accountId: sellerId,
          accountName: seller.storeName,
          refreshToken: tokens.refreshToken!,
          refreshTokenExpiresIn: AUTHORIZATION_SECONDS,
        },
        secretKeys(),
      ),
    );
    forgetAmazonToken(tenantId);
    return back("amazon-verbunden");
  } catch (error) {
    console.error("Amazon verbinden fehlgeschlagen", {
      tenantId,
      reason: error instanceof Error ? error.message : "unbekannt",
    });
    return back(
      error instanceof Error && error.message.includes("Amazon.de")
        ? "amazon-nicht-de"
        : "amazon-fehler",
    );
  }
}
