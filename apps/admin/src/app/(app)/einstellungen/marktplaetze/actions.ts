"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  amazonConsentUrl,
  disconnectMarketplace,
  ebayConsentUrl,
  updateMarketplaceSettings,
  withTenant,
} from "@wawisys/db";
import {
  AMAZON_COOKIE_PATH,
  AMAZON_STATE_COOKIE,
  amazonConfig,
  amazonConfigured,
  forgetAmazonToken,
  syncAmazonTenant,
} from "@/lib/amazon";
import { db } from "@/lib/db";
import {
  EBAY_REDIRECT_PATH,
  EBAY_STATE_COOKIE,
  ebayConfig,
  ebayConfigured,
  ebayMessage,
  forgetEbayToken,
  setupEbayAccount,
  syncEbayTenant,
} from "@/lib/ebay";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";

const PAGE = "/einstellungen/marktplaetze";

/** Verbinden starten: weiter zu eBay, dort meldet sich der Händler an und stimmt zu */
export async function connectEbayAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  if (!ebayConfigured()) redirect(`${PAGE}?hinweis=ebay-nicht-eingerichtet`);
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(EBAY_STATE_COOKIE, `${state}.${tenant.tenantId}`, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: EBAY_REDIRECT_PATH,
    maxAge: 600,
  });
  redirect(ebayConsentUrl(ebayConfig(), state));
}

export interface PolicyState {
  error?: string;
  saved?: string;
}

const policyId = z
  .string()
  .trim()
  .min(1, "Bitte eine Richtlinie wählen.")
  .max(40)
  .regex(/^\d+$/, "Unbekannte Richtlinie.");
const policySchema = z.object({
  fulfillmentPolicyId: policyId,
  paymentPolicyId: policyId,
  returnPolicyId: policyId,
});

export async function savePoliciesAction(_prev: PolicyState, form: FormData): Promise<PolicyState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = policySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const saved = await withTenant(db, tenant.tenantId, (tx) =>
    updateMarketplaceSettings(tx, "ebay", parsed.data),
  );
  if (!saved) return { error: "eBay ist nicht verbunden." };
  revalidatePath(PAGE);
  return { saved: "Gespeichert. Neue Angebote nutzen diese Richtlinien." };
}

/** Versandort und Richtlinien noch einmal einrichten (z. B. nachdem die Firmenadresse ergänzt ist) */
export async function setupEbayAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  let hint = "ebay-eingerichtet";
  try {
    if (await setupEbayAccount(tenant.tenantId)) hint = "ebay-verbunden-unvollstaendig";
  } catch (error) {
    console.error("[ebay] Einrichtung:", ebayMessage(error));
    hint = "ebay-fehler";
  }
  redirect(`${PAGE}?hinweis=${hint}`);
}

export async function syncEbayAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await syncEbayTenant(tenant.tenantId);
  revalidatePath(PAGE);
  redirect(`${PAGE}?hinweis=ebay-abgeglichen`);
}

export async function disconnectEbayAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => disconnectMarketplace(tx, "ebay"));
  forgetEbayToken(tenant.tenantId);
  redirect(`${PAGE}?hinweis=ebay-getrennt`);
}

/* ---------- Amazon ---------- */

/** Freigabe starten: weiter zu Seller Central, dort stimmt der Händler zu */
export async function connectAmazonAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  if (!amazonConfigured()) redirect(`${PAGE}?hinweis=amazon-nicht-eingerichtet`);
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(AMAZON_STATE_COOKIE, `${state}.${tenant.tenantId}`, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: AMAZON_COOKIE_PATH,
    maxAge: 600,
  });
  redirect(amazonConsentUrl(amazonConfig(), state));
}

export async function syncAmazonAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await syncAmazonTenant(tenant.tenantId);
  revalidatePath(PAGE);
  redirect(`${PAGE}?hinweis=amazon-abgeglichen`);
}

export async function disconnectAmazonAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => disconnectMarketplace(tx, "amazon"));
  forgetAmazonToken(tenant.tenantId);
  redirect(`${PAGE}?hinweis=amazon-getrennt`);
}
