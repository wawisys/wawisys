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
  MARKETPLACE_CHANNELS,
  ottoAuthorizeUrl,
  ottoInstallUrl,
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
import {
  forgetOttoToken,
  OTTO_COOKIE_PATH,
  OTTO_STATE_COOKIE,
  ottoConfig,
  ottoConfigured,
  syncOttoTenant,
} from "@/lib/otto";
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

/** Befristete Rabatte übertragen an oder aus (Sprint N12) – wirkt beim nächsten Abgleich */
export async function saveMarketplaceSalesAction(
  _prev: PolicyState,
  form: FormData,
): Promise<PolicyState> {
  const { tenant } = await requirePermission("settings:write");
  const channel = z.enum(MARKETPLACE_CHANNELS).safeParse(form.get("channel"));
  if (!channel.success) return { error: "Unbekannter Marktplatz." };
  const sales = form.get("sales") === "on";
  const saved = await withTenant(db, tenant.tenantId, (tx) =>
    updateMarketplaceSettings(tx, channel.data, { sales }),
  );
  if (!saved) return { error: "Der Marktplatz ist nicht verbunden." };
  revalidatePath(PAGE);
  return {
    saved: sales
      ? "Gespeichert. Laufende Rabatte gehen mit dem nächsten Abgleich mit."
      : "Gespeichert. Mit dem nächsten Abgleich gilt wieder der normale Preis.",
  };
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

/* ---------- OTTO ---------- */

/**
 * Verbinden starten: Installationslink der App (mit state) – oder, wenn die App schon installiert
 * ist (`installed`), gleich die Anmeldung bei OTTO. OTTO schickt Händler mit installierter App vom
 * Installationslink nur in die Übersicht in OTTO Partner Connect.
 */
export async function connectOttoAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  if (!ottoConfigured()) redirect(`${PAGE}?hinweis=otto-nicht-eingerichtet`);
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(OTTO_STATE_COOKIE, `${state}.${tenant.tenantId}`, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: OTTO_COOKIE_PATH,
    maxAge: 600,
  });
  const config = ottoConfig();
  redirect(
    form.get("installed") === "1" ? ottoAuthorizeUrl(config, state) : ottoInstallUrl(config, state),
  );
}

const ottoSettingsSchema = z.object({
  shippingProfileId: z
    .string()
    .trim()
    .min(1, "Bitte ein Versandprofil wählen.")
    .max(60)
    .regex(/^[A-Za-z0-9-]+$/, "Unbekanntes Versandprofil."),
  name: z.string().trim().min(2, "Bitte den Namen der Firma angeben.").max(100),
  address: z
    .string()
    .trim()
    .min(8, "Bitte die vollständige Anschrift angeben (Straße, PLZ, Ort, Land).")
    .max(300),
  regionCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2}$/, "Land bitte als Kürzel, z. B. DE.")),
  email: z.union([z.literal(""), z.email("Bitte eine gültige E-Mail angeben.").max(100)]),
  url: z.union([
    z.literal(""),
    z.url("Bitte eine vollständige Adresse mit https:// angeben.").max(300),
  ]),
  phone: z.string().trim().max(20, "Die Telefonnummer ist zu lang (höchstens 20 Zeichen)."),
  role: z.enum(["DISTRIBUTOR", "MANUFACTURER"]).default("DISTRIBUTOR"),
});

/** Versandprofil und Angaben zur Produktsicherheit (Händler, GPSR) für alle OTTO-Angebote */
export async function saveOttoSettingsAction(
  _prev: PolicyState,
  form: FormData,
): Promise<PolicyState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = ottoSettingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { shippingProfileId, ...contact } = parsed.data;
  if (!contact.email && !contact.url)
    return { error: "OTTO braucht für die Produktsicherheit eine E-Mail oder eine Website." };
  const saved = await withTenant(db, tenant.tenantId, (tx) =>
    updateMarketplaceSettings(tx, "otto", { shippingProfileId, productSafety: contact }),
  );
  if (!saved) return { error: "OTTO ist nicht verbunden." };
  revalidatePath(PAGE);
  return { saved: "Gespeichert. Gilt für alle OTTO-Angebote." };
}

export async function syncOttoAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await syncOttoTenant(tenant.tenantId);
  revalidatePath(PAGE);
  redirect(`${PAGE}?hinweis=otto-abgeglichen`);
}

export async function disconnectOttoAction(): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) => disconnectMarketplace(tx, "otto"));
  forgetOttoToken(tenant.tenantId);
  redirect(`${PAGE}?hinweis=otto-getrennt`);
}
