"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  deletePaymentAccount,
  getPaymentAccount,
  onlinePaymentUrls,
  OnlinePaymentAuthError,
  OnlinePaymentError,
  InvoiceSettingsError,
  ReminderError,
  saveInvoiceSettings,
  saveReminderSettings,
  savePaymentAccount,
  sealOnlineCredentials,
  stripeKeyMode,
  verifyOnlineAccess,
  withTenant,
  type OnlineAccess,
  type OnlineProvider,
} from "@wawisys/db";
import { parsePrice } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { open, seal, secretKeys } from "@/lib/secret-box";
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

/* ---------- PayPal und Stripe (eigene Zugangsdaten des Händlers) ---------- */

export interface OnlineState {
  error?: string;
  saved?: string;
}

const paypalSchema = z.object({
  mode: z.enum(["test", "live"], { error: "Bitte Sandbox oder Live wählen." }),
  clientId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{20,128}$/, "Das ist keine PayPal-Client-ID."),
  secret: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{20,128}$/, "Das ist kein PayPal-Secret."),
});

const stripeSchema = z
  .string()
  .trim()
  .refine(
    (key) => stripeKeyMode(key) !== null,
    "Das ist kein Stripe-Secret-Key (sk_test_… oder sk_live_…).",
  );

async function verifyAndSave(tenantId: string, access: OnlineAccess): Promise<OnlineState> {
  const label = access.provider === "paypal" ? "PayPal" : "Stripe";
  try {
    await verifyOnlineAccess(access);
  } catch (error) {
    if (error instanceof OnlinePaymentAuthError)
      return {
        error:
          access.provider === "paypal"
            ? `PayPal kennt diese Zugangsdaten in der Umgebung „${access.mode === "live" ? "Live" : "Sandbox"}“ nicht.`
            : "Stripe kennt diesen Schlüssel nicht.",
      };
    if (error instanceof OnlinePaymentError)
      return { error: `${error.message} Später erneut versuchen.` };
    throw error;
  }
  const sealed = sealOnlineCredentials(
    access.provider,
    { key: access.key, secret: access.secret },
    tenantId,
    secretKeys(),
  );
  await withTenant(db, tenantId, (tx) =>
    savePaymentAccount(tx, tenantId, { provider: access.provider, mode: access.mode, ...sealed }),
  );
  revalidatePath("/einstellungen/zahlung");
  return {
    saved:
      access.mode === "live"
        ? `Gespeichert. ${label} wird angeboten, sobald dein Shop geöffnet ist.`
        : `Gespeichert. ${label} wird im Entwurf für Testbestellungen angeboten.`,
  };
}

export async function savePaypalAction(_prev: OnlineState, form: FormData): Promise<OnlineState> {
  const { tenant } = await requirePermission("payments:write");
  const parsed = paypalSchema.safeParse({
    mode: form.get("mode"),
    clientId: form.get("clientId"),
    secret: form.get("secret"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return verifyAndSave(tenant.tenantId, {
    provider: "paypal",
    mode: parsed.data.mode,
    key: parsed.data.clientId,
    secret: parsed.data.secret,
    urls: onlinePaymentUrls(env),
  });
}

export async function saveStripeAction(_prev: OnlineState, form: FormData): Promise<OnlineState> {
  const { tenant } = await requirePermission("payments:write");
  const parsed = stripeSchema.safeParse(form.get("apiKey"));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return verifyAndSave(tenant.tenantId, {
    provider: "stripe",
    mode: stripeKeyMode(parsed.data)!,
    key: parsed.data,
    secret: null,
    urls: onlinePaymentUrls(env),
  });
}

const onlineProviderSchema = z.enum(["paypal", "stripe"]);

/** PayPal oder Stripe trennen – offene Zahlungen storniert der Abgleich nach drei Stunden */
export async function removeOnlineAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("payments:write");
  const provider = onlineProviderSchema.safeParse(form.get("provider"));
  if (!provider.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    deletePaymentAccount(tx, tenant.tenantId, provider.data satisfies OnlineProvider),
  );
  revalidatePath("/einstellungen/zahlung");
}

export interface ReminderState {
  error?: string;
  saved?: string;
}

/** Leeres Feld = Stufe aus; sonst ganze Tage */
const optionalDays = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.coerce
    .number({ error: "Bitte eine Zahl in Tagen eingeben." })
    .int("Bitte ganze Tage eingeben.")
    .min(1, "Mindestens 1 Tag.")
    .nullable(),
);

const reminderSchema = z.object({
  enabled: z.boolean(),
  firstDays: z.coerce
    .number({ error: "Bitte eine Zahl in Tagen eingeben." })
    .int("Bitte ganze Tage eingeben."),
  secondDays: optionalDays,
  cancelDays: optionalDays,
});

/** Zahlungserinnerungen bei Vorkasse (Phase O) */
export async function saveRemindersAction(
  _prev: ReminderState,
  form: FormData,
): Promise<ReminderState> {
  const { tenant } = await requirePermission("payments:write");
  const parsed = reminderSchema.safeParse({
    enabled: form.get("enabled") === "on",
    firstDays: form.get("firstDays"),
    secondDays: form.get("secondDays") ?? "",
    cancelDays: form.get("cancelDays") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveReminderSettings(tx, tenant.tenantId, parsed.data),
    );
  } catch (error) {
    if (error instanceof ReminderError) return { error: error.message };
    throw error;
  }
  revalidatePath("/einstellungen/zahlung");
  return {
    saved: parsed.data.enabled
      ? "Gespeichert – offene Vorkasse-Bestellungen werden ab jetzt erinnert."
      : "Gespeichert – automatische Zahlungserinnerungen sind aus.",
  };
}

export interface InvoiceState {
  error?: string;
  saved?: string;
}

const days = (label: string) =>
  z.coerce
    .number({ error: `${label}: bitte eine Zahl in Tagen eingeben.` })
    .int(`${label}: bitte ganze Tage eingeben.`);

const invoiceSchema = z.object({
  enabled: z.boolean(),
  termDays: days("Zahlungsziel"),
  autoDunning: z.boolean(),
  levels: z.coerce.number().int(),
  firstDays: days("Zahlungserinnerung"),
  intervalDays: days("Zahlungsfrist"),
  fee: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const cents = v === "" ? 0 : parsePrice(v);
      if (cents === null) {
        ctx.addIssue({
          code: "custom",
          message: "Mahngebühr: bitte einen Betrag wie 2,50 eingeben.",
        });
        return z.NEVER;
      }
      return cents;
    }),
  interestEnabled: z.boolean(),
  /** „1,27“ oder „-0,88“ Prozent → Hundertstel Prozent; leer = nicht eingetragen */
  baseRate: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const m = /^([-−]?)(\d{1,2})(?:[.,](\d{1,2}))?\s*%?$/.exec(v);
      if (!m) {
        ctx.addIssue({
          code: "custom",
          message: "Basiszinssatz: bitte eine Zahl wie 1,27 oder -0,88 eingeben.",
        });
        return z.NEVER;
      }
      const value = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
      return m[1] ? -value : value;
    }),
});

/** Kauf auf Rechnung und Mahnwesen (Phase O2), Verzugszinsen (O3) */
export async function saveInvoiceAction(
  _prev: InvoiceState,
  form: FormData,
): Promise<InvoiceState> {
  const { tenant } = await requirePermission("payments:write");
  const parsed = invoiceSchema.safeParse({
    enabled: form.get("enabled") === "on",
    termDays: form.get("termDays"),
    autoDunning: form.get("autoDunning") === "on",
    levels: form.get("levels"),
    firstDays: form.get("firstDays"),
    intervalDays: form.get("intervalDays"),
    fee: String(form.get("fee") ?? ""),
    interestEnabled: form.get("interestEnabled") === "on",
    baseRate: String(form.get("baseRate") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveInvoiceSettings(tx, tenant.tenantId, parsed.data),
    );
  } catch (error) {
    if (error instanceof InvoiceSettingsError) return { error: error.message };
    throw error;
  }
  revalidatePath("/einstellungen/zahlung");
  return {
    saved: !parsed.data.enabled
      ? "Gespeichert – Kauf auf Rechnung ist aus."
      : parsed.data.autoDunning
        ? "Gespeichert – freigegebene Kunden können auf Rechnung kaufen, gemahnt wird automatisch."
        : "Gespeichert – freigegebene Kunden können auf Rechnung kaufen. Mahnungen schickst du unter „Offene Posten“.",
  };
}
