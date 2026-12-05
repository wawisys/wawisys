"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { chatgptAdsFormSchema, eventsBody, sendEvents, testEvent } from "@wawisys/apps/chatgpt-ads";
import {
  chatgptAdsShop,
  ensureChatgptAdsSettings,
  newFeedToken,
  resetConversion,
  updateChatgptAdsSettings,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { open, seal } from "@/lib/secret-box";
import { requirePermission } from "@/lib/session";
import { shopUrl } from "@/lib/urls";

const PATH = "/einstellungen/chatgpt-ads";

export interface ChatgptAdsFormState {
  error?: string;
  notice?: string;
  fieldErrors?: Record<string, string>;
}

/** Einstellungen speichern (settings:write). Leerer API-Schlüssel behält den gespeicherten. */
export async function saveChatgptAdsAction(
  _prev: ChatgptAdsFormState,
  form: FormData,
): Promise<ChatgptAdsFormState> {
  const { session, tenant } = await requirePermission("settings:write");
  const raw = Object.fromEntries(
    [...form.entries()].filter(([k, v]) => k !== "sendOn" && typeof v === "string"),
  );
  const parsed = chatgptAdsFormSchema.safeParse({ ...raw, sendOn: form.getAll("sendOn") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Bitte prüfe die markierten Angaben.", fieldErrors };
  }
  const { apiKey, deleteApiKey, ...values } = parsed.data;
  const result = await withTenant(db, tenant.tenantId, async (tx) => {
    const current = await ensureChatgptAdsSettings(tx, tenant.tenantId);
    const apiKeyEncrypted = deleteApiKey
      ? null
      : apiKey
        ? seal(apiKey, "chatgpt_ads_settings.api_key_encrypted", tenant.tenantId)
        : current.apiKeyEncrypted;
    if (values.conversionsEnabled && !values.pixelId) {
      return { error: "Für das Tracking brauchst du eine Pixel-ID.", field: "pixelId" };
    }
    if (values.conversionsEnabled && values.serverEnabled && !apiKeyEncrypted) {
      return {
        error: "Für Server-Events brauchst du einen API-Schlüssel – oder schalte sie aus.",
        field: "apiKey",
      };
    }
    await updateChatgptAdsSettings(
      tx,
      tenant.tenantId,
      { ...values, apiKeyEncrypted },
      session.user.id,
    );
    return null;
  });
  if (result) return { error: result.error, fieldErrors: { [result.field]: result.error } };
  revalidatePath(PATH);
  return { notice: "Gespeichert." };
}

/** Neue Feed-Adresse: die alte liefert sofort 404 – danach in ChatGPT Ads neu eintragen */
export async function newFeedUrlAction(): Promise<void> {
  const { session, tenant } = await requirePermission("settings:write");
  await withTenant(db, tenant.tenantId, (tx) =>
    updateChatgptAdsSettings(tx, tenant.tenantId, { feedToken: newFeedToken() }, session.user.id),
  );
  revalidatePath(PATH);
}

export interface TestEventState {
  ok?: boolean;
  status?: number | null;
  body?: string;
  error?: string;
}

/** Test-Event mit den gespeicherten Zugangsdaten – immer validate_only, zählt nie */
export async function testEventAction(): Promise<TestEventState> {
  const { tenant } = await requirePermission("settings:write");
  const data = await withTenant(db, tenant.tenantId, async (tx) => ({
    settings: await ensureChatgptAdsSettings(tx, tenant.tenantId),
    shop: await chatgptAdsShop(tx),
  }));
  const { settings, shop } = data;
  if (!settings.pixelId || !settings.apiKeyEncrypted) {
    return { error: "Erst Pixel-ID und API-Schlüssel speichern." };
  }
  let apiKey: string;
  try {
    apiKey = open(
      settings.apiKeyEncrypted,
      "chatgpt_ads_settings.api_key_encrypted",
      tenant.tenantId,
    );
  } catch {
    return { error: "Der gespeicherte Schlüssel ließ sich nicht lesen – bitte neu eintragen." };
  }
  const origin = shop?.primaryDomain
    ? `https://${shop.primaryDomain}`
    : shopUrl(shop?.slug ?? "shop");
  const result = await sendEvents(settings.pixelId, apiKey, eventsBody([testEvent(origin)], true));
  return { ok: result.ok, status: result.status, body: result.body };
}

/** Fehlgeschlagene oder übersprungene Übertragung erneut vormerken */
export async function resendConversionAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  const orderId = z.uuid().safeParse(form.get("orderId"));
  if (!orderId.success) return;
  await withTenant(db, tenant.tenantId, (tx) => resetConversion(tx, tenant.tenantId, orderId.data));
  revalidatePath(PATH);
}
