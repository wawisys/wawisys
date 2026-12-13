import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { open, seal, sealContext, type SecretKeys } from "../secret-box.js";
import { orders, paymentAccounts } from "../schema/index.js";

/* Zugänge zu Zahlungsanbietern. Alle Funktionen erwarten withTenant. */

export type PaymentAccount = typeof paymentAccounts.$inferSelect;
export type PaymentProvider = "mollie" | "paypal" | "stripe";

export async function getPaymentAccount(
  tx: Tx,
  provider: PaymentProvider,
): Promise<PaymentAccount | null> {
  const [row] = await tx
    .select()
    .from(paymentAccounts)
    .where(eq(paymentAccounts.provider, provider));
  return row ?? null;
}

export async function savePaymentAccount(
  tx: Tx,
  tenantId: string,
  account: Pick<PaymentAccount, "provider" | "mode" | "secretEncrypted" | "keyHint">,
): Promise<void> {
  await tx
    .insert(paymentAccounts)
    .values({ tenantId, ...account })
    .onConflictDoUpdate({
      target: [paymentAccounts.tenantId, paymentAccounts.provider],
      set: {
        mode: account.mode,
        secretEncrypted: account.secretEncrypted,
        keyHint: account.keyHint,
        updatedAt: new Date(),
      },
    });
}

export async function deletePaymentAccount(
  tx: Tx,
  tenantId: string,
  provider: PaymentProvider,
): Promise<void> {
  await tx
    .delete(paymentAccounts)
    .where(and(eq(paymentAccounts.tenantId, tenantId), eq(paymentAccounts.provider, provider)));
}

/*
 * Mollie Connect (OAuth, ENTSCHEIDUNGEN.md Punkt 44): Der Händler verbindet sein Mollie-Konto im
 * Admin, statt einen Schlüssel zu kopieren. Gespeichert wird das Erneuerungs-Token (läuft nicht
 * ab) und das jeweilige Zugriffs-Token (eine Stunde), beides verschlüsselt. Admin und Storefront
 * holen den Zugang über mollieAccess – abgelaufene Zugriffs-Tokens werden dabei erneuert.
 */

export interface MollieOAuthConfig {
  clientId?: string | undefined;
  clientSecret?: string | undefined;
  /** https://api.mollie.com/oauth2/tokens (in Tests ein Nachbau) */
  tokenUrl: string;
  /** Schlüssel der Feldverschlüsselung (ENCRYPTION_KEYS + Altgeheimnisse) */
  secretKeys: SecretKeys;
}

export interface MollieAccess {
  /** Bearer-Token für die Mollie-API */
  token: string;
  oauth: boolean;
  /** Nur OAuth: Pflicht beim Anlegen von Zahlungen */
  profileId: string | null;
}

export class MollieAuthError extends Error {}

/** Darf der Shop Mollie anbieten? Schlüssel: Modus passt zum Shop; OAuth: Test immer, live erst nach Freischaltung */
export function mollieUsable(account: PaymentAccount | null, shopLive: boolean): boolean {
  if (!account) return false;
  if (account.auth === "oauth") return !shopLive || account.liveReady;
  return account.mode === (shopLive ? "live" : "test");
}

/** Token-Anfrage bei Mollie (Code einlösen oder erneuern), Zugangsdaten per Basic-Auth */
export async function mollieTokenRequest(
  config: MollieOAuthConfig,
  params: Record<string, string>,
): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scope: string | null;
}> {
  if (!config.clientId || !config.clientSecret) {
    throw new MollieAuthError("Mollie Connect ist nicht eingerichtet.");
  }
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  let res: Response;
  try {
    res = await fetch(config.tokenUrl, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(params),
    });
  } catch {
    throw new MollieAuthError("Mollie ist gerade nicht erreichbar.");
  }
  const body = (await res.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  } | null;
  if (!res.ok || !body?.access_token) {
    throw new MollieAuthError(`Mollie hat den Zugang abgelehnt (${res.status}).`);
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresIn: typeof body.expires_in === "number" ? body.expires_in : 3600,
    scope: typeof body.scope === "string" ? body.scope : null,
  };
}

/** Verbindung speichern (nach dem Einlösen des Codes) – ersetzt einen bisherigen Schlüssel */
export async function saveMollieOAuth(
  tx: Tx,
  tenantId: string,
  input: {
    refreshToken: string;
    accessToken: string;
    expiresIn: number;
    profileId: string;
    accountName: string | null;
    liveReady: boolean;
    scope: string | null;
  },
  secretKeys: SecretKeys,
): Promise<void> {
  const values = {
    auth: "oauth" as const,
    mode: input.liveReady ? ("live" as const) : ("test" as const),
    secretEncrypted: seal(
      input.refreshToken,
      secretKeys,
      sealContext("payment_accounts.secret_encrypted", tenantId),
    ),
    keyHint: input.profileId.slice(-4),
    accessTokenEncrypted: seal(
      input.accessToken,
      secretKeys,
      sealContext("payment_accounts.access_token_encrypted", tenantId),
    ),
    accessExpiresAt: new Date(Date.now() + input.expiresIn * 1000),
    profileId: input.profileId,
    accountName: input.accountName,
    liveReady: input.liveReady,
    oauthScopes: input.scope,
    updatedAt: new Date(),
  };
  await tx
    .insert(paymentAccounts)
    .values({ tenantId, provider: "mollie", ...values })
    .onConflictDoUpdate({
      target: [paymentAccounts.tenantId, paymentAccounts.provider],
      set: values,
    });
}

/** Freischaltung für echtes Geld nachtragen (Mollie prüft das Konto nach der Verbindung) */
export async function setMollieLiveReady(tx: Tx, liveReady: boolean): Promise<void> {
  await tx
    .update(paymentAccounts)
    .set({ liveReady, mode: liveReady ? "live" : "test" })
    .where(and(eq(paymentAccounts.provider, "mollie"), eq(paymentAccounts.auth, "oauth")));
}

/**
 * Zugang zu Mollie für diese Firma, oder null ohne Verbindung. Bei OAuth wird ein Zugriffs-Token,
 * das in der nächsten Minute abläuft, vorher erneuert und gespeichert.
 */
export async function mollieAccess(
  tx: Tx,
  config: MollieOAuthConfig,
): Promise<MollieAccess | null> {
  const account = await getPaymentAccount(tx, "mollie");
  if (!account) return null;
  const secretContext = sealContext("payment_accounts.secret_encrypted", account.tenantId);
  const accessContext = sealContext("payment_accounts.access_token_encrypted", account.tenantId);
  if (account.auth !== "oauth") {
    return {
      token: open(account.secretEncrypted, config.secretKeys, secretContext),
      oauth: false,
      profileId: null,
    };
  }
  const fresh =
    account.accessTokenEncrypted &&
    account.accessExpiresAt &&
    account.accessExpiresAt.getTime() - Date.now() > 60_000;
  if (fresh) {
    return {
      token: open(account.accessTokenEncrypted!, config.secretKeys, accessContext),
      oauth: true,
      profileId: account.profileId,
    };
  }
  const refreshed = await mollieTokenRequest(config, {
    grant_type: "refresh_token",
    refresh_token: open(account.secretEncrypted, config.secretKeys, secretContext),
  });
  await tx
    .update(paymentAccounts)
    .set({
      accessTokenEncrypted: seal(refreshed.accessToken, config.secretKeys, accessContext),
      accessExpiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
      ...(refreshed.refreshToken
        ? { secretEncrypted: seal(refreshed.refreshToken, config.secretKeys, secretContext) }
        : {}),
      ...(refreshed.scope ? { oauthScopes: refreshed.scope } : {}),
    })
    .where(eq(paymentAccounts.provider, "mollie"));
  return { token: refreshed.accessToken, oauth: true, profileId: account.profileId };
}

/** Fehlende Berechtigungen einer Mollie-Connect-Verbindung (unbekannt = keine Angabe → alle fehlen) */
export function missingMollieScopes(
  account: PaymentAccount | null,
  wanted: readonly string[],
): string[] {
  if (account?.auth !== "oauth") return [];
  const granted = new Set((account.oauthScopes ?? "").split(/\s+/).filter(Boolean));
  return wanted.filter((scope) => !granted.has(scope));
}

/* PayPal und Stripe: offene Zahlungen für den Abgleich im Worker (online-payment.ts) */

/** Firmen mit offenen PayPal-/Stripe-Bestellungen (über Tenant-Grenzen, nur Kennungen) */
export async function onlinePaymentTenants(db: Executor): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`select online_payment_tenants() as id`);
  return rows.map((r) => r.id);
}

/** Offene PayPal-/Stripe-Bestellungen dieser Firma, älteste zuerst (withTenant) */
export async function openOnlinePaymentOrders(tx: Tx, limit = 100) {
  return tx
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.status, "new"),
        inArray(orders.paymentProvider, ["paypal", "stripe"]),
        isNotNull(orders.paymentRef),
      ),
    )
    .orderBy(orders.createdAt)
    .limit(limit);
}
