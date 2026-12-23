import { open, seal, sealContext, type SecretKeys } from "./secret-box.js";
import type { PaymentAccount } from "./queries/payments.js";

/*
 * PayPal und Stripe als Zahlarten im Shop (Len, 12.12.): Der Händler trägt seine eigenen Zugangs-
 * daten ein (PayPal: REST-App mit Client-ID und Secret; Stripe: Secret Key), das Geld geht direkt
 * an ihn. Ohne SDK – wir brauchen nur „Zahlung anlegen“, „Status abfragen“ (PayPal: dabei
 * einziehen) und „erstatten“. Wie bei Mollie zählt nie eine eingehende Meldung, sondern nur der
 * Status, den wir selbst abfragen: bei der Rückkehr des Kunden und im Abgleich des Workers.
 */

export type OnlineProvider = "paypal" | "stripe";
export const ONLINE_PROVIDERS: readonly OnlineProvider[] = ["paypal", "stripe"];

export function isOnlineProvider(value: string): value is OnlineProvider {
  return (ONLINE_PROVIDERS as readonly string[]).includes(value);
}

export interface OnlinePaymentUrls {
  /** https://api.stripe.com (in Tests ein Nachbau) */
  stripe: string;
  /** https://api-m.paypal.com */
  paypalLive: string;
  /** https://api-m.sandbox.paypal.com */
  paypalSandbox: string;
}

export const DEFAULT_ONLINE_PAYMENT_URLS: OnlinePaymentUrls = {
  stripe: "https://api.stripe.com",
  paypalLive: "https://api-m.paypal.com",
  paypalSandbox: "https://api-m.sandbox.paypal.com",
};

/** URLs aus der Umgebung (STRIPE_API_URL, PAYPAL_MERCHANT_LIVE_URL, PAYPAL_MERCHANT_SANDBOX_URL) */
export function onlinePaymentUrls(env: {
  STRIPE_API_URL?: string | undefined;
  PAYPAL_MERCHANT_LIVE_URL?: string | undefined;
  PAYPAL_MERCHANT_SANDBOX_URL?: string | undefined;
}): OnlinePaymentUrls {
  return {
    stripe: env.STRIPE_API_URL || DEFAULT_ONLINE_PAYMENT_URLS.stripe,
    paypalLive: env.PAYPAL_MERCHANT_LIVE_URL || DEFAULT_ONLINE_PAYMENT_URLS.paypalLive,
    paypalSandbox: env.PAYPAL_MERCHANT_SANDBOX_URL || DEFAULT_ONLINE_PAYMENT_URLS.paypalSandbox,
  };
}

export interface OnlineAccess {
  provider: OnlineProvider;
  mode: "test" | "live";
  /** Stripe: Secret Key; PayPal: Client-ID */
  key: string;
  /** Nur PayPal: Secret der REST-App */
  secret: string | null;
  urls: OnlinePaymentUrls;
}

/** Fehler beim Anbieter – Text ist für den Händler gedacht (Admin) bzw. fürs Log (Shop) */
export class OnlinePaymentError extends Error {}
/** Anbieter lehnt die Zugangsdaten ab */
export class OnlinePaymentAuthError extends OnlinePaymentError {}

const TIMEOUT_MS = 10_000;
const LABEL: Record<OnlineProvider, string> = { paypal: "PayPal", stripe: "Stripe" };

/* ---------- Zugangsdaten speichern und lesen ---------- */

/** Was in payment_accounts.secret_encrypted liegt: Stripe-Schlüssel bzw. PayPal-JSON */
export function sealOnlineCredentials(
  provider: OnlineProvider,
  credentials: { key: string; secret?: string | null },
  tenantId: string,
  keys: SecretKeys,
): { secretEncrypted: string; keyHint: string } {
  const plain =
    provider === "stripe"
      ? credentials.key
      : JSON.stringify({ clientId: credentials.key, secret: credentials.secret ?? "" });
  return {
    secretEncrypted: seal(plain, keys, sealContext("payment_accounts.secret_encrypted", tenantId)),
    keyHint: credentials.key.slice(-4),
  };
}

export function onlineAccessFor(
  account: PaymentAccount,
  keys: SecretKeys,
  urls: OnlinePaymentUrls,
): OnlineAccess {
  if (!isOnlineProvider(account.provider)) throw new OnlinePaymentError("Unbekannter Anbieter");
  const plain = open(
    account.secretEncrypted,
    keys,
    sealContext("payment_accounts.secret_encrypted", account.tenantId),
  );
  if (account.provider === "stripe") {
    return { provider: "stripe", mode: account.mode, key: plain, secret: null, urls };
  }
  const parsed = JSON.parse(plain) as { clientId?: string; secret?: string };
  return {
    provider: "paypal",
    mode: account.mode,
    key: parsed.clientId ?? "",
    secret: parsed.secret ?? "",
    urls,
  };
}

/** Darf der Shop diese Zahlart anbieten? Testzugang im Entwurf, Live-Zugang im geöffneten Shop */
export function onlineUsable(account: PaymentAccount | null, shopLive: boolean): boolean {
  return Boolean(account) && account!.mode === (shopLive ? "live" : "test");
}

/* ---------- HTTP ---------- */

type Json = Record<string, unknown>;

async function send(
  provider: OnlineProvider,
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: Json | null }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new OnlinePaymentError(`${LABEL[provider]} ist gerade nicht erreichbar.`);
  }
  const body = (await res.json().catch(() => null)) as Json | null;
  if (res.status === 401) {
    throw new OnlinePaymentAuthError(`${LABEL[provider]} kennt diese Zugangsdaten nicht.`);
  }
  return { status: res.status, body };
}

function failure(provider: OnlineProvider, status: number, body: Json | null): OnlinePaymentError {
  const stripe = (body?.error as { message?: string } | undefined)?.message;
  const paypal =
    ((body?.details as { description?: string }[] | undefined)?.[0]?.description ??
      (body?.message as string | undefined)) ||
    undefined;
  return new OnlinePaymentError(
    `${LABEL[provider]} ${status}: ${stripe ?? paypal ?? "unerwartete Antwort"}`,
  );
}

/** Stripe erwartet Formulardaten mit Klammer-Schlüsseln: line_items[0][quantity]=1 */
export function stripeForm(data: Json, prefix = ""): URLSearchParams {
  const out = new URLSearchParams();
  const walk = (value: unknown, key: string) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${key}[${i}]`));
    else if (typeof value === "object")
      for (const [k, v] of Object.entries(value as Json)) walk(v, key ? `${key}[${k}]` : k);
    else out.append(key, String(value));
  };
  walk(data, prefix);
  return out;
}

async function stripe(
  access: OnlineAccess,
  method: "GET" | "POST",
  path: string,
  data?: Json,
  idempotencyKey?: string,
): Promise<Json> {
  const { status, body } = await send("stripe", `${access.urls.stripe}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${access.key}`,
      ...(data ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    ...(data ? { body: stripeForm(data).toString() } : {}),
  });
  if (status >= 300 || !body) throw failure("stripe", status, body);
  return body;
}

function paypalBase(access: OnlineAccess): string {
  return access.mode === "live" ? access.urls.paypalLive : access.urls.paypalSandbox;
}

async function paypalToken(access: OnlineAccess): Promise<string> {
  const basic = Buffer.from(`${access.key}:${access.secret ?? ""}`).toString("base64");
  const { status, body } = await send("paypal", `${paypalBase(access)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const token = body?.access_token;
  if (status >= 300 || typeof token !== "string") {
    if (status === 400 || status === 403)
      throw new OnlinePaymentAuthError("PayPal kennt diese Zugangsdaten nicht.");
    throw failure("paypal", status, body);
  }
  return token;
}

async function paypal(
  access: OnlineAccess,
  method: "GET" | "POST",
  path: string,
  data?: Json,
  requestId?: string,
): Promise<{ status: number; body: Json }> {
  const token = await paypalToken(access);
  const { status, body } = await send("paypal", `${paypalBase(access)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(requestId ? { "PayPal-Request-Id": requestId } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  if (!body) throw failure("paypal", status, body);
  return { status, body };
}

/* ---------- Zugang prüfen ---------- */

/**
 * Zugangsdaten beim Anbieter prüfen. Stripe: Modus aus dem Schlüssel (sk_test_/rk_test_ = Test);
 * PayPal: Token in der gewählten Umgebung (Sandbox = Test).
 */
export async function verifyOnlineAccess(access: OnlineAccess): Promise<void> {
  if (access.provider === "stripe") {
    await stripe(access, "GET", "/v1/balance");
    return;
  }
  await paypalToken(access);
}

export function stripeKeyMode(key: string): "test" | "live" | null {
  const m = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/.exec(key);
  return m ? (m[2] as "test" | "live") : null;
}

/* ---------- Zahlung anlegen ---------- */

export interface OnlineCheckoutInput {
  orderId: string;
  number: number;
  /** Cent, brutto */
  total: number;
  shopName: string;
  email: string;
  /** Rückkehr nach der Zahlung */
  returnUrl: string;
  /** Rückkehr bei Abbruch */
  cancelUrl: string;
}

export interface OnlineCheckout {
  ref: string;
  url: string;
  status: string;
}

const euros = (cents: number) => (cents / 100).toFixed(2);

export async function createOnlineCheckout(
  access: OnlineAccess,
  input: OnlineCheckoutInput,
): Promise<OnlineCheckout> {
  const description = `${input.shopName} – Bestellung ${input.number}`.slice(0, 127);
  if (access.provider === "stripe") {
    const body = await stripe(
      access,
      "POST",
      "/v1/checkout/sessions",
      {
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: input.total,
              product_data: { name: description },
            },
          },
        ],
        customer_email: input.email,
        client_reference_id: input.orderId,
        metadata: { orderId: input.orderId },
        payment_intent_data: { metadata: { orderId: input.orderId }, description },
        locale: "de",
        success_url: input.returnUrl,
        cancel_url: input.cancelUrl,
        // Danach verfällt die Sitzung; der Abgleich storniert dann die Bestellung
        expires_at: Math.floor(Date.now() / 1000) + 2 * 60 * 60,
      },
      `checkout-${input.orderId}`,
    );
    const id = body.id;
    const url = body.url;
    if (typeof id !== "string" || !id.startsWith("cs_") || typeof url !== "string")
      throw new OnlinePaymentError("Stripe: unerwartete Antwort");
    return { ref: id, url, status: "open" };
  }
  const { status, body } = await paypal(
    access,
    "POST",
    "/v2/checkout/orders",
    {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: input.orderId,
          custom_id: input.orderId,
          description,
          amount: { currency_code: "EUR", value: euros(input.total) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: input.shopName.slice(0, 127),
            locale: "de-DE",
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
            return_url: input.returnUrl,
            cancel_url: input.cancelUrl,
          },
        },
      },
    },
    `checkout-${input.orderId}`,
  );
  if (status >= 300) throw failure("paypal", status, body);
  const links = (body.links as { rel?: string; href?: string }[] | undefined) ?? [];
  const url = links.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href;
  const id = body.id;
  if (typeof id !== "string" || !/^[A-Z0-9]{10,40}$/.test(id) || !url)
    throw new OnlinePaymentError("PayPal: unerwartete Antwort");
  return { ref: id, url, status: String(body.status ?? "CREATED") };
}

/* ---------- Status abfragen (PayPal: einziehen) ---------- */

export interface OnlinePaymentState {
  /** Für applyPaymentStatus: paid, open, failed, expired, canceled */
  status: "paid" | "open" | "failed" | "expired" | "canceled";
  /** Rohstatus beim Anbieter, fürs Feld payment_status */
  raw: string;
  /** Bestellung, zu der die Zahlung laut Anbieter gehört */
  orderId: string | null;
}

/** Stripe-Sitzung bzw. PayPal-Order abfragen; eine freigegebene PayPal-Zahlung wird dabei eingezogen */
export async function fetchOnlinePayment(
  access: OnlineAccess,
  ref: string,
): Promise<OnlinePaymentState> {
  if (access.provider === "stripe") {
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(ref)) throw new OnlinePaymentError("Ungültige ID");
    const body = await stripe(
      access,
      "GET",
      `/v1/checkout/sessions/${ref}?expand[]=payment_intent`,
    );
    const orderId = (body.metadata as { orderId?: string } | undefined)?.orderId ?? null;
    const session = String(body.status ?? "");
    const payment = String(body.payment_status ?? "");
    const intent = (body.payment_intent as { status?: string } | null | undefined)?.status;
    const raw = intent ? `${session}/${payment}/${intent}` : `${session}/${payment}`;
    if (payment === "paid") return { status: "paid", raw, orderId };
    if (session === "expired") return { status: "expired", raw, orderId };
    // Spätere Zahlarten (z. B. SEPA): Sitzung fertig, Zahlung läuft noch oder ist gescheitert
    if (session === "complete" && (intent === "canceled" || intent === "requires_payment_method"))
      return { status: "failed", raw, orderId };
    return { status: "open", raw, orderId };
  }
  if (!/^[A-Z0-9]{10,40}$/.test(ref)) throw new OnlinePaymentError("Ungültige ID");
  let { status, body } = await paypal(access, "GET", `/v2/checkout/orders/${ref}`);
  if (status >= 300) throw failure("paypal", status, body);
  if (body.status === "APPROVED") {
    // Der Kunde hat bei PayPal zugestimmt – erst das Einziehen bewegt Geld
    ({ status, body } = await paypal(
      access,
      "POST",
      `/v2/checkout/orders/${ref}/capture`,
      {},
      `capture-${ref}`,
    ));
    // Schon eingezogen (z. B. Rückkehr und Worker gleichzeitig): Stand neu holen
    if (status === 422)
      ({ status, body } = await paypal(access, "GET", `/v2/checkout/orders/${ref}`));
    if (status >= 300) throw failure("paypal", status, body);
  }
  const unit = (body.purchase_units as Json[] | undefined)?.[0];
  const orderId = (unit?.custom_id as string | undefined) ?? null;
  const capture = ((unit?.payments as { captures?: { status?: string }[] } | undefined)?.captures ??
    [])[0];
  const raw = capture?.status ? `${body.status}/${capture.status}` : String(body.status ?? "");
  if (body.status === "COMPLETED" && capture?.status === "COMPLETED")
    return { status: "paid", raw, orderId };
  if (capture?.status === "DECLINED" || capture?.status === "FAILED")
    return { status: "failed", raw, orderId };
  if (body.status === "VOIDED") return { status: "canceled", raw, orderId };
  return { status: "open", raw, orderId };
}

/**
 * Kunde hat abgebrochen: Stripe-Sitzung schließen, damit sie nicht später noch bezahlt wird.
 * true = darf storniert werden. Stripe schließt nur offene Sitzungen – eine abgeschlossene mit
 * laufender Zahlung (z. B. SEPA-Lastschrift „processing“) lehnt es ab, dann bleibt die Bestellung
 * offen, sonst ginge das Geld später an einer stornierten Bestellung vorbei.
 */
export async function abandonOnlineCheckout(access: OnlineAccess, ref: string): Promise<boolean> {
  if (access.provider !== "stripe") return true; // PayPal: ohne Zustimmung fließt nichts
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(ref)) return false;
  try {
    const body = await stripe(access, "POST", `/v1/checkout/sessions/${ref}/expire`, {});
    return body.status === "expired";
  } catch {
    return false;
  }
}

/* ---------- Erstatten ---------- */

/**
 * Betrag (Cent) erstatten; gibt die ID der Erstattung beim Anbieter zurück. `key` macht die
 * Erstattung idempotent (Rücksendung: ihre ID, damit zwei gleich hohe Teilerstattungen nicht
 * zusammenfallen); Standard ist Zahlung und Betrag.
 */
export async function refundOnlinePayment(
  access: OnlineAccess,
  ref: string,
  amount: number,
  note: string,
  key?: string,
): Promise<string> {
  if (access.provider === "stripe") {
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(ref)) throw new OnlinePaymentError("Ungültige ID");
    const session = await stripe(access, "GET", `/v1/checkout/sessions/${ref}`);
    const intent = session.payment_intent;
    if (typeof intent !== "string") throw new OnlinePaymentError("Stripe: keine Zahlung gefunden.");
    const refund = await stripe(
      access,
      "POST",
      "/v1/refunds",
      { payment_intent: intent, amount, metadata: { note } },
      key ?? `refund-${ref}-${amount}`,
    );
    if (typeof refund.id !== "string") throw new OnlinePaymentError("Stripe: unerwartete Antwort");
    return refund.id;
  }
  if (!/^[A-Z0-9]{10,40}$/.test(ref)) throw new OnlinePaymentError("Ungültige ID");
  const { status, body } = await paypal(access, "GET", `/v2/checkout/orders/${ref}`);
  if (status >= 300) throw failure("paypal", status, body);
  const unit = (body.purchase_units as Json[] | undefined)?.[0];
  const captureId = ((unit?.payments as { captures?: { id?: string }[] } | undefined)?.captures ??
    [])[0]?.id;
  if (!captureId) throw new OnlinePaymentError("PayPal: keine eingezogene Zahlung gefunden.");
  const refund = await paypal(
    access,
    "POST",
    `/v2/payments/captures/${captureId}/refund`,
    {
      amount: { currency_code: "EUR", value: euros(amount) },
      note_to_payer: note.slice(0, 255),
    },
    key ?? `refund-${captureId}-${amount}`,
  );
  if (refund.status >= 300 || typeof refund.body.id !== "string")
    throw failure("paypal", refund.status, refund.body);
  return refund.body.id;
}
