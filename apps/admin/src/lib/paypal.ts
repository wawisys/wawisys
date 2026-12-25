import { paypalAmount, type Billing } from "@wawisys/db";
import { env } from "./env";

/*
 * Der einzige Weg zu PayPal (Phase T, ENTSCHEIDUNGEN.md, Punkt 33; Vorlage: wanalyse S16).
 * Vier Aufrufe: Abo anlegen, abfragen, kündigen, Webhook prüfen. Was ein Abo kostet, steht in
 * packages/db/src/plans.ts; was bei uns gilt, entscheidet lib/billing.ts.
 *
 * Der Preis kommt nicht aus dem Plan: Bei PayPal liegt je Takt ein Plan (monatlich, jährlich)
 * mit 19 % USt obendrauf. Den Nettobetrag setzt jeder Abschluss selbst – eine Preisänderung
 * heißt dann nur plans.ts ändern, nicht Pläne bei PayPal nachziehen.
 *
 * Nichts über den Zahler verlässt diese Datei: gelesen werden nur Status, Kennungen und der
 * nächste Abbuchungstag.
 */

export function paypalBase(): string {
  if (env.PAYPAL_TEST_URL) return env.PAYPAL_TEST_URL;
  return env.PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

/** Zugang und Pläne da? Ohne sie bleibt Einstellungen → Abo-Tarif geschlossen. */
export function paypalConfigured(): boolean {
  return Boolean(
    env.PAYPAL_CLIENT_ID &&
    env.PAYPAL_CLIENT_SECRET &&
    env.PAYPAL_PLAN_MONTHLY &&
    env.PAYPAL_PLAN_YEARLY,
  );
}

/** Webhook nur mit eigener ID – lokal gibt es keinen (PayPal erreicht localhost nicht) */
export function paypalWebhookConfigured(): boolean {
  return paypalConfigured() && Boolean(env.PAYPAL_WEBHOOK_ID);
}

/** Fehler bei PayPal – mit Status, ohne Antwortkörper (der kann Zahlerdaten enthalten) */
export class PaypalError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`PayPal antwortete auf ${path} mit ${status}.`);
  }
}

let token: { value: string; until: number } | null = null;

/** Zugangstoken, zwischengespeichert bis eine Minute vor Ablauf (PayPal: rund neun Stunden) */
async function accessToken(): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const basic = Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString(
    "base64",
  );
  const response = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!response.ok) throw new PaypalError(response.status, "/v1/oauth2/token");
  const data = (await response.json()) as { access_token: string; expires_in: number };
  token = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
  return token.value;
}

/** Nur für Tests */
export function forgetPaypalToken() {
  token = null;
}

async function request<T>(
  path: string,
  options: { method: "GET" | "POST"; body?: unknown; requestId?: string },
): Promise<T | null> {
  const response = await fetch(`${paypalBase()}${path}`, {
    method: options.method,
    headers: {
      authorization: `Bearer ${await accessToken()}`,
      "content-type": "application/json",
      // Doppelklick oder Netzfehler: unter demselben Schlüssel legt PayPal kein zweites Abo an
      ...(options.requestId ? { "paypal-request-id": options.requestId } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });
  if (!response.ok) throw new PaypalError(response.status, path);
  if (response.status === 204) return null;
  return (await response.json()) as T;
}

export interface PaypalSubscription {
  id: string;
  /** APPROVAL_PENDING, APPROVED, ACTIVE, SUSPENDED, CANCELLED, EXPIRED */
  status: string;
  /** Unsere Firma, beim Anlegen als custom_id mitgegeben */
  tenantId: string | null;
  nextBilling: Date | null;
}

interface RawSubscription {
  id: string;
  status: string;
  custom_id?: string;
  billing_info?: { next_billing_time?: string };
  links?: { href: string; rel: string }[];
}

function read(raw: RawSubscription): PaypalSubscription {
  const next = raw.billing_info?.next_billing_time;
  return {
    id: raw.id,
    status: raw.status,
    tenantId: raw.custom_id ?? null,
    nextBilling: next ? new Date(next) : null,
  };
}

/**
 * Abo bei PayPal anlegen; zurück kommt die Adresse, unter der der Händler es bestätigt.
 * Bezahlt ist danach noch nichts (APPROVAL_PENDING).
 */
export async function createPaypalSubscription(input: {
  /** Unsere Zeile – Idempotenzschlüssel */
  subscriptionId: string;
  tenantId: string;
  billing: Billing;
  netCents: number;
  /** Downgrade (T2): erste Abbuchung erst zum Ende des laufenden Abos */
  startTime?: Date | null;
  returnUrl: string;
  cancelUrl: string;
}): Promise<{ paypalId: string; approveUrl: string }> {
  const raw = await request<RawSubscription>("/v1/billing/subscriptions", {
    method: "POST",
    requestId: input.subscriptionId,
    body: {
      plan_id: input.billing === "yearly" ? env.PAYPAL_PLAN_YEARLY : env.PAYPAL_PLAN_MONTHLY,
      custom_id: input.tenantId,
      ...(input.startTime ? { start_time: input.startTime.toISOString() } : {}),
      plan: {
        billing_cycles: [
          {
            sequence: 1,
            total_cycles: 0,
            pricing_scheme: {
              fixed_price: { value: paypalAmount(input.netCents), currency_code: "EUR" },
            },
          },
        ],
      },
      application_context: {
        brand_name: "wawisys",
        locale: "de-DE",
        shipping_preference: "NO_SHIPPING",
        user_action: "SUBSCRIBE_NOW",
        return_url: input.returnUrl,
        cancel_url: input.cancelUrl,
      },
    },
  });
  const approveUrl = raw?.links?.find((link) => link.rel === "approve")?.href;
  if (!raw || !approveUrl) throw new PaypalError(502, "/v1/billing/subscriptions (ohne Link)");
  return { paypalId: raw.id, approveUrl };
}

/** Stand eines Abos – die einzige Wahrheit darüber */
export async function getPaypalSubscription(paypalId: string): Promise<PaypalSubscription> {
  const raw = await request<RawSubscription>(
    `/v1/billing/subscriptions/${encodeURIComponent(paypalId)}`,
    { method: "GET" },
  );
  if (!raw) throw new PaypalError(502, "/v1/billing/subscriptions/{id} (leer)");
  return read(raw);
}

/** Zahlungsstatus, nach denen das Abo sofort nicht mehr gilt (Len, 26.10.) */
const REVERSED_PAYMENTS = new Set(["REFUNDED", "REVERSED"]);

/**
 * Ist die letzte Zahlung eines Abos zurückgebucht oder erstattet? Gefragt wird PayPal (Liste der
 * Transaktionen), nicht der Webhook. null, wenn es noch keine Zahlung gibt.
 */
export async function lastPaymentReversed(paypalId: string, since: Date): Promise<boolean | null> {
  const query = new URLSearchParams({
    start_time: since.toISOString(),
    end_time: new Date().toISOString(),
  });
  const raw = await request<{ transactions?: { status?: string; time?: string }[] }>(
    `/v1/billing/subscriptions/${encodeURIComponent(paypalId)}/transactions?${query}`,
    { method: "GET" },
  );
  const latest = (raw?.transactions ?? [])
    .filter((t) => t.time && t.status)
    .sort((a, b) => Date.parse(b.time!) - Date.parse(a.time!))[0];
  return latest ? REVERSED_PAYMENTS.has(latest.status!) : null;
}

export interface PaypalPayment {
  /** Kennung der Zahlung (sale_id) – darauf wird erstattet */
  id: string;
  grossCents: number;
  time: Date;
}

/** Letzte abgeschlossene Zahlung eines Abos – Grundlage der Erstattung beim Upgrade (T2) */
export async function lastCompletedPayment(
  paypalId: string,
  since: Date,
): Promise<PaypalPayment | null> {
  const query = new URLSearchParams({
    start_time: since.toISOString(),
    end_time: new Date().toISOString(),
  });
  const raw = await request<{
    transactions?: {
      id?: string;
      status?: string;
      time?: string;
      amount_with_breakdown?: { gross_amount?: { value?: string; currency_code?: string } };
    }[];
  }>(`/v1/billing/subscriptions/${encodeURIComponent(paypalId)}/transactions?${query}`, {
    method: "GET",
  });
  const latest = (raw?.transactions ?? [])
    .filter((t) => t.id && t.time && t.status === "COMPLETED")
    .sort((a, b) => Date.parse(b.time!) - Date.parse(a.time!))[0];
  const gross = latest?.amount_with_breakdown?.gross_amount;
  if (!latest || gross?.currency_code !== "EUR" || !gross.value) return null;
  const cents = Math.round(Number(gross.value) * 100);
  if (!Number.isFinite(cents)) return null;
  return { id: latest.id!, grossCents: cents, time: new Date(latest.time!) };
}

export interface PaypalTransaction extends PaypalPayment {
  /** COMPLETED, PARTIALLY_REFUNDED, REFUNDED, REVERSED, PENDING, DECLINED … */
  status: string;
}

/**
 * Alle Zahlungen eines Abos seit `since` (T3: je Zahlung eine Rechnung). Nur Euro; Zahlungen in
 * anderer Währung gibt es bei wawisys nicht und werden übergangen.
 */
export async function listSubscriptionTransactions(
  paypalId: string,
  since: Date,
  until = new Date(),
): Promise<PaypalTransaction[]> {
  const query = new URLSearchParams({
    start_time: since.toISOString(),
    end_time: until.toISOString(),
  });
  const raw = await request<{
    transactions?: {
      id?: string;
      status?: string;
      time?: string;
      amount_with_breakdown?: { gross_amount?: { value?: string; currency_code?: string } };
    }[];
  }>(`/v1/billing/subscriptions/${encodeURIComponent(paypalId)}/transactions?${query}`, {
    method: "GET",
  });
  const result: PaypalTransaction[] = [];
  for (const t of raw?.transactions ?? []) {
    const gross = t.amount_with_breakdown?.gross_amount;
    if (!t.id || !t.time || !t.status || gross?.currency_code !== "EUR" || !gross.value) continue;
    const cents = Math.round(Number(gross.value) * 100);
    if (!Number.isFinite(cents)) continue;
    result.push({ id: t.id, status: t.status, grossCents: cents, time: new Date(t.time) });
  }
  return result.sort((a, b) => a.time.getTime() - b.time.getTime());
}

/**
 * Teil einer Zahlung erstatten. Der Schlüssel macht Wiederholungen harmlos: Unter derselben
 * Kennung erstattet PayPal nur einmal.
 */
export async function refundPayment(input: {
  saleId: string;
  cents: number;
  requestId: string;
}): Promise<void> {
  await request(`/v1/payments/sale/${encodeURIComponent(input.saleId)}/refund`, {
    method: "POST",
    requestId: input.requestId,
    body: {
      amount: { total: paypalAmount(input.cents), currency: "EUR" },
      description: "Tarifwechsel bei wawisys: nicht genutzter Zeitraum",
    },
  });
}

/** Abo zu einer Zahlung – Erstattungen nennen nur die Zahlung (sale_id), nicht das Abo */
export async function subscriptionIdOfSale(saleId: string): Promise<string | null> {
  const sale = await request<{ billing_agreement_id?: string }>(
    `/v1/payments/sale/${encodeURIComponent(saleId)}`,
    { method: "GET" },
  );
  return typeof sale?.billing_agreement_id === "string" ? sale.billing_agreement_id : null;
}

/** Kündigen; ein schon gekündigtes Abo beantwortet PayPal mit 422 – das ist hier kein Fehler */
export async function cancelPaypalSubscription(paypalId: string, reason: string): Promise<void> {
  try {
    await request(`/v1/billing/subscriptions/${encodeURIComponent(paypalId)}/cancel`, {
      method: "POST",
      body: { reason: reason.slice(0, 127) },
    });
  } catch (error) {
    if (error instanceof PaypalError && error.status === 422) return;
    throw error;
  }
}

const SIGNATURE_HEADERS = {
  auth_algo: "paypal-auth-algo",
  cert_url: "paypal-cert-url",
  transmission_id: "paypal-transmission-id",
  transmission_sig: "paypal-transmission-sig",
  transmission_time: "paypal-transmission-time",
} as const;

/**
 * Kommt der Webhook wirklich von PayPal? Geprüft wird bei PayPal selbst, nicht mit eigener
 * Kryptografie – sonst müssten wir eine Zertifikatsadresse aus einem fremden Header abrufen.
 */
export async function verifyPaypalWebhook(headers: Headers, event: unknown): Promise<boolean> {
  const fields: Record<string, string> = {};
  for (const [field, name] of Object.entries(SIGNATURE_HEADERS)) {
    const value = headers.get(name);
    if (!value) return false;
    fields[field] = value;
  }
  const result = await request<{ verification_status: string }>(
    "/v1/notifications/verify-webhook-signature",
    {
      method: "POST",
      body: { ...fields, webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: event },
    },
  );
  return result?.verification_status === "SUCCESS";
}

/** Welche Abo-Kennung ein Webhook betrifft: Abo-Ereignisse direkt, Zahlungen über die Vereinbarung */
export function subscriptionIdFromEvent(event: unknown): string | null {
  if (!event || typeof event !== "object") return null;
  const { event_type: type, resource } = event as {
    event_type?: unknown;
    resource?: { id?: unknown; billing_agreement_id?: unknown };
  };
  if (typeof type !== "string" || !resource) return null;
  if (type.startsWith("BILLING.SUBSCRIPTION.") && typeof resource.id === "string") {
    return resource.id;
  }
  if (type.startsWith("PAYMENT.SALE.") && typeof resource.billing_agreement_id === "string") {
    return resource.billing_agreement_id;
  }
  return null;
}

/**
 * Wie subscriptionIdFromEvent, aber auch für Erstattungen und Rückbuchungen: Deren Ressource ist
 * die Erstattung mit sale_id – das Abo dazu nennt PayPal auf Nachfrage.
 */
export async function resolveSubscriptionId(event: unknown): Promise<string | null> {
  const direct = subscriptionIdFromEvent(event);
  if (direct) return direct;
  const { event_type: type, resource } = (event ?? {}) as {
    event_type?: unknown;
    resource?: { sale_id?: unknown };
  };
  if (
    (type === "PAYMENT.SALE.REFUNDED" || type === "PAYMENT.SALE.REVERSED") &&
    typeof resource?.sale_id === "string" &&
    /^[A-Z0-9]{6,40}$/.test(resource.sale_id)
  ) {
    return subscriptionIdOfSale(resource.sale_id);
  }
  return null;
}
