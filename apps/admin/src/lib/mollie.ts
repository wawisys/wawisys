import { mollieAccess, MollieAuthError, type MollieAccess, type Tx } from "@wawisys/db";
import { env } from "./env";
import { secretKeys } from "./secret-box";

/*
 * Mollie im Admin: Erstattungen (Storno) und Mollie Connect (Verbinden, Freischaltung abfragen).
 * Zahlungen legt die Storefront an (apps/storefront/src/lib/mollie.ts); beide nutzen den Zugang
 * des Händlers – Schlüssel oder OAuth (ENTSCHEIDUNGEN.md, Punkte 17 und 44).
 */

export class MollieRefundError extends Error {}

/** Berechtigungen der App – vorher festgelegt, eine neue verlangt eine neue Zustimmung aller Händler */
export const MOLLIE_SCOPES = [
  "payments.read",
  "payments.write",
  "refunds.read",
  "refunds.write",
  "profiles.read",
  "organizations.read",
  "onboarding.read",
  // Kundenabos (Phase S, ENTSCHEIDUNGEN.md Punkt 45): Mollie-Kunde und Mandat für Abbuchungen
  "customers.read",
  "customers.write",
  "mandates.read",
  "mandates.write",
] as const;

export const MOLLIE_REDIRECT_PATH = "/api/mollie/verbinden";

/** Cookie für die Rückkehr von Mollie: zufälliger state und die Firma (CSRF-Schutz, 10 min) */
export const MOLLIE_STATE_COOKIE = "wws_mollie_state";

export function mollieConnectConfigured(): boolean {
  return Boolean(env.MOLLIE_CLIENT_ID && env.MOLLIE_CLIENT_SECRET);
}

export const mollieOAuthConfig = () => ({
  clientId: env.MOLLIE_CLIENT_ID,
  clientSecret: env.MOLLIE_CLIENT_SECRET,
  tokenUrl: `${env.MOLLIE_OAUTH_URL}/tokens`,
  secretKeys: secretKeys(),
});

export function adminMollieAccess(tx: Tx): Promise<MollieAccess | null> {
  return mollieAccess(tx, mollieOAuthConfig());
}

/** GET auf die Mollie-API mit einem Token; null bei Fehler */
export async function mollieGet<T>(token: string, path: string): Promise<T | null> {
  try {
    const res = await fetch(`${env.MOLLIE_API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Darf das verbundene Konto echtes Geld annehmen? (onboarding.read) */
export async function mollieCanReceivePayments(token: string): Promise<boolean | null> {
  const body = await mollieGet<{ canReceivePayments?: boolean }>(token, "/onboarding/me");
  return typeof body?.canReceivePayments === "boolean" ? body.canReceivePayments : null;
}

export async function refundMolliePayment(
  tx: Tx,
  payment: {
    ref: string;
    total: number;
    number: number;
    test: boolean;
    /** Text der Erstattung bei Mollie; Standard „Storno Bestellung …“ */
    description?: string;
    /** Idempotenz-Schlüssel (Rücksendung: ihre ID) – Mollie legt dann keine zweite Erstattung an */
    idempotencyKey?: string;
  },
): Promise<string> {
  let access: MollieAccess | null;
  try {
    access = await adminMollieAccess(tx);
  } catch (error) {
    if (error instanceof MollieAuthError) throw new MollieRefundError(error.message);
    throw error;
  }
  if (!access)
    throw new MollieRefundError("Mollie ist nicht mehr verbunden (Einstellungen → Zahlung).");
  if (!/^tr_[A-Za-z0-9]+$/.test(payment.ref)) throw new MollieRefundError("Ungültige Zahlungs-ID.");
  let res: Response;
  try {
    res = await fetch(`${env.MOLLIE_API_URL}/payments/${payment.ref}/refunds`, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${access.token}`,
        "Content-Type": "application/json",
        ...(payment.idempotencyKey ? { "Idempotency-Key": payment.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        amount: { currency: "EUR", value: (payment.total / 100).toFixed(2) },
        description: payment.description ?? `Storno Bestellung ${payment.number}`,
        ...(access.oauth ? { testmode: payment.test } : {}),
      }),
    });
  } catch {
    throw new MollieRefundError("Mollie ist gerade nicht erreichbar. Später erneut versuchen.");
  }
  const body = (await res.json().catch(() => null)) as { id?: string; detail?: string } | null;
  if (!res.ok || !body?.id) {
    throw new MollieRefundError(
      `Mollie hat die Erstattung abgelehnt: ${body?.detail ?? `Fehler ${res.status}`}`,
    );
  }
  return body.id;
}

/** Mollie hat eine Abbuchung abgelehnt (z. B. Mandat widerrufen) – kein erneuter Versuch sinnvoll */
export class MollieChargeRejected extends Error {}

export interface MollieChargeResult {
  id: string;
  status: string;
}

/**
 * Abbuchung einer Abo-Verlängerung (Sprint S3) über das Mandat, ohne Kunde im Browser
 * (`sequenceType: "recurring"`). Der Idempotenz-Schlüssel je Bestellung sorgt dafür, dass ein
 * wiederholter Aufruf (Absturz nach dem Senden, zweiter Worker) dieselbe Zahlung liefert statt
 * einer zweiten. Netzwerkfehler und 5xx werfen `Error` (später erneut), Ablehnungen
 * `MollieChargeRejected`.
 */
export async function chargeMollieMandate(
  access: MollieAccess,
  input: {
    idempotencyKey: string;
    customerId: string;
    mandateId: string;
    total: number;
    description: string;
    orderId: string;
    test: boolean;
    webhookUrl: string | null;
  },
): Promise<MollieChargeResult> {
  const res = await fetch(`${env.MOLLIE_API_URL}/payments`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${access.token}`,
      "Content-Type": "application/json",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({
      ...(access.oauth ? { profileId: access.profileId, testmode: input.test } : {}),
      amount: { currency: "EUR", value: (input.total / 100).toFixed(2) },
      description: input.description,
      sequenceType: "recurring",
      customerId: input.customerId,
      mandateId: input.mandateId,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      metadata: { orderId: input.orderId },
    }),
  });
  const body = (await res.json().catch(() => null)) as {
    id?: string;
    status?: string;
    detail?: string;
  } | null;
  if (res.ok && body?.id && body.status && /^tr_[A-Za-z0-9]+$/.test(body.id)) {
    return { id: body.id, status: body.status };
  }
  if (res.status >= 400 && res.status < 500 && res.status !== 429) {
    throw new MollieChargeRejected(body?.detail ?? `Mollie ${res.status}`);
  }
  throw new Error(`Mollie ${res.status}: ${body?.detail ?? "unerwartete Antwort"}`);
}

/** Status einer Zahlung abfragen (Planer, falls der Webhook nicht ankam); null bei Fehler */
export async function molliePaymentStatus(
  access: MollieAccess,
  id: string,
  test: boolean,
): Promise<string | null> {
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) return null;
  const body = await mollieGet<{ status?: string }>(
    access.token,
    `/payments/${id}${access.oauth && test ? "?testmode=true" : ""}`,
  );
  return body?.status ?? null;
}
