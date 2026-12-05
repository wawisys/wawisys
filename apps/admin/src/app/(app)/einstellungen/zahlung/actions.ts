"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  deletePaymentAccount,
  getPaymentAccount,
  savePaymentAccount,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { open, seal } from "@/lib/secret-box";
import { env } from "@/lib/env";
import {
  MOLLIE_REDIRECT_PATH,
  MOLLIE_SCOPES,
  MOLLIE_STATE_COOKIE,
  mollieConnectConfigured,
} from "@/lib/mollie";
import { requirePermission } from "@/lib/session";

export interface MollieState {
  error?: string;
  /** Zahlarten, die Mollie für diesen Schlüssel freigeschaltet hat */
  methods?: string[];
}

const keySchema = z
  .string()
  .trim()
  .regex(
    /^(test|live)_[A-Za-z0-9]{20,}$/,
    "Das ist kein Mollie-API-Schlüssel (test_… oder live_…).",
  );

/** Schlüssel prüfen (Mollie fragt nach den Zahlarten) und verschlüsselt speichern */
export async function saveMollieAction(_prev: MollieState, form: FormData): Promise<MollieState> {
  const { tenant } = await requirePermission("payments:write");
  const parsed = keySchema.safeParse(form.get("apiKey"));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const apiKey = parsed.data;

  let methods: string[];
  try {
    const res = await fetch(`${env.MOLLIE_API_URL}/methods`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return { error: "Mollie kennt diesen Schlüssel nicht." };
    if (!res.ok)
      return { error: `Mollie antwortet mit Fehler ${res.status}. Später erneut versuchen.` };
    const body = (await res.json()) as { _embedded?: { methods?: { description: string }[] } };
    methods = (body._embedded?.methods ?? []).map((m) => m.description);
  } catch {
    return { error: "Mollie ist gerade nicht erreichbar. Später erneut versuchen." };
  }

  await withTenant(db, tenant.tenantId, (tx) =>
    savePaymentAccount(tx, tenant.tenantId, {
      provider: "mollie",
      mode: apiKey.startsWith("live_") ? "live" : "test",
      secretEncrypted: seal(apiKey, "payment_accounts.secret_encrypted", tenant.tenantId),
      keyHint: apiKey.slice(-4),
    }),
  );
  revalidatePath("/einstellungen/zahlung");
  return { methods };
}

/** Mollie Connect starten: weiter zu Mollie, dort meldet sich der Händler an und stimmt zu */
export async function connectMollieAction(): Promise<void> {
  const { tenant } = await requirePermission("payments:write");
  if (!mollieConnectConfigured()) redirect("/einstellungen/zahlung?hinweis=nicht-eingerichtet");
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(MOLLIE_STATE_COOKIE, `${state}.${tenant.tenantId}`, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: MOLLIE_REDIRECT_PATH,
    maxAge: 600,
  });
  const url = new URL(env.MOLLIE_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: env.MOLLIE_CLIENT_ID!,
    redirect_uri: `${env.APP_URL}${MOLLIE_REDIRECT_PATH}`,
    state,
    scope: MOLLIE_SCOPES.join(" "),
    response_type: "code",
    approval_prompt: "auto",
    locale: "de_DE",
  }).toString();
  redirect(url.toString());
}

/** Trennen: bei Mollie Connect das Erneuerungs-Token widerrufen (best effort), dann löschen */
export async function removeMollieAction(): Promise<void> {
  const { tenant } = await requirePermission("payments:write");
  const account = await withTenant(db, tenant.tenantId, (tx) => getPaymentAccount(tx, "mollie"));
  if (account?.auth === "oauth" && mollieConnectConfigured()) {
    const basic = Buffer.from(`${env.MOLLIE_CLIENT_ID}:${env.MOLLIE_CLIENT_SECRET}`).toString(
      "base64",
    );
    await fetch(`${env.MOLLIE_OAUTH_URL}/tokens`, {
      method: "DELETE",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        token_type_hint: "refresh_token",
        token: open(account.secretEncrypted, "payment_accounts.secret_encrypted", tenant.tenantId),
      }),
    }).catch(() => null);
  }
  await withTenant(db, tenant.tenantId, (tx) =>
    deletePaymentAccount(tx, tenant.tenantId, "mollie"),
  );
  revalidatePath("/einstellungen/zahlung");
}
