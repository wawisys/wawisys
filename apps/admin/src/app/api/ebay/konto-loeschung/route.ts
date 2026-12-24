import { NextResponse } from "next/server";
import {
  ebayAppToken,
  ebayChallengeResponse,
  ebayPublicKey,
  marketplaceAccountDeleted,
  parseEbayDeletion,
  parseEbaySignature,
  verifyEbaySignature,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { EBAY_DELETION_PATH, ebayConfig, ebayConfigured } from "@/lib/ebay";
import { env } from "@/lib/env";

/*
 * Pflicht-Endpunkt jeder eBay-App (Phase N): eBay meldet hier, wenn ein Nutzer sein Konto
 * schließt (MARKETPLACE_ACCOUNT_DELETION). Ohne diesen Endpunkt schaltet eBay die Schlüssel nicht
 * frei. GET = Prüfung der Adresse mit challenge_code, POST = Meldung mit Signatur. Wir löschen die
 * Verbindung des Verkäufers und seinen Mitgliedsnamen in Bestellungen (marketplace_account_deleted).
 */

export const dynamic = "force-dynamic";

const endpoint = () => `${env.APP_URL}${EBAY_DELETION_PATH}`;

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("challenge_code");
  if (!code || code.length > 200 || !env.EBAY_VERIFICATION_TOKEN)
    return NextResponse.json({ error: "nicht eingerichtet" }, { status: 400 });
  return NextResponse.json({
    challengeResponse: ebayChallengeResponse(code, env.EBAY_VERIFICATION_TOKEN, endpoint()),
  });
}

/** Öffentliche Schlüssel eine Stunde zwischenspeichern (eBay empfiehlt das ausdrücklich) */
const keys = new Map<string, { key: string; expires: number }>();
let appToken: { token: string; expires: number } | null = null;

async function publicKey(kid: string): Promise<string> {
  const cached = keys.get(kid);
  if (cached && cached.expires > Date.now()) return cached.key;
  const config = ebayConfig();
  if (!appToken || appToken.expires < Date.now() + 60_000) {
    const t = await ebayAppToken(config);
    appToken = { token: t.accessToken, expires: Date.now() + t.expiresIn * 1000 };
  }
  const { key } = await ebayPublicKey({ config, token: appToken.token }, kid);
  keys.set(kid, { key, expires: Date.now() + 60 * 60 * 1000 });
  return key;
}

export async function POST(request: Request) {
  if (!ebayConfigured()) return new NextResponse(null, { status: 503 });
  const raw = await request.text();
  if (raw.length > 64_000) return new NextResponse(null, { status: 413 });
  const signature = parseEbaySignature(request.headers.get("x-ebay-signature") ?? "");
  if (!signature) return new NextResponse(null, { status: 412 });
  let valid = false;
  try {
    valid = verifyEbaySignature(raw, signature.signature, await publicKey(signature.kid));
  } catch (error) {
    // Schlüssel nicht abrufbar: eBay soll es später noch einmal schicken
    console.error(
      "[ebay] Schlüssel für Kontolöschung nicht abrufbar:",
      error instanceof Error ? error.message : error,
    );
    return new NextResponse(null, { status: 500 });
  }
  if (!valid) return new NextResponse(null, { status: 412 });
  const deletion = parseEbayDeletion(raw);
  // Andere Themen bestätigen wir, ohne etwas zu tun
  if (deletion) await marketplaceAccountDeleted(db, "ebay", deletion);
  return new NextResponse(null, { status: 204 });
}
