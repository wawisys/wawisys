import { mollieAccess, type MollieAccess, type Tx } from "@wawisys/db";
import { env } from "./env";
import { secretKeys } from "./secret-keys";

/*
 * Mollie-Zahlungen mit dem Schlüssel des Händlers (ENTSCHEIDUNGEN.md, Punkt 17). Ohne SDK – wir
 * brauchen nur „Zahlung anlegen“ und „Zahlung abfragen“, für Abos dazu „Kunde anlegen“. Webhooks von Mollie sind nicht signiert;
 * deshalb zählt nie der Inhalt einer Meldung, sondern nur der Status, den wir selbst abfragen.
 */

export interface MolliePayment {
  id: string;
  status: string;
  metadata: { orderId?: string } | null;
  checkoutUrl: string | null;
  /** Bei Abos: Mollie-Kunde und – nach der ersten Zahlung – das Mandat für Abbuchungen */
  customerId: string | null;
  mandateId: string | null;
}

export class MollieError extends Error {}

const TIMEOUT_MS = 10_000;

/**
 * Zugang des Händlers – Schlüssel oder Mollie Connect (OAuth, Token wird bei Bedarf erneuert) –
 * oder null, wenn Mollie nicht eingerichtet ist
 */
export function mollieAccount(tx: Tx): Promise<MollieAccess | null> {
  return mollieAccess(tx, {
    clientId: env.MOLLIE_CLIENT_ID,
    clientSecret: env.MOLLIE_CLIENT_SECRET,
    tokenUrl: `${env.MOLLIE_OAUTH_URL}/tokens`,
    secretKeys: secretKeys(),
  });
}

async function request(apiKey: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${env.MOLLIE_API_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  const body = (await res.json().catch(() => null)) as {
    id?: string;
    status?: string;
    metadata?: { orderId?: string } | null;
    detail?: string;
    customerId?: string | null;
    mandateId?: string | null;
    _links?: { checkout?: { href?: string } };
  } | null;
  if (!res.ok || !body?.id) {
    throw new MollieError(`Mollie ${res.status}: ${body?.detail ?? "unerwartete Antwort"}`);
  }
  return { ...body, id: body.id };
}

async function call(apiKey: string, path: string, init: RequestInit = {}): Promise<MolliePayment> {
  const body = await request(apiKey, path, init);
  if (!body.status) throw new MollieError("Mollie: unerwartete Antwort");
  return {
    id: body.id,
    status: body.status,
    metadata: body.metadata ?? null,
    checkoutUrl: body._links?.checkout?.href ?? null,
    customerId: body.customerId ?? null,
    mandateId: body.mandateId ?? null,
  };
}

/**
 * Mollie-Kunde für ein Abo (Sprint S2). Nur an ihm hängt später das Mandat; Kartendaten liegen
 * nie bei uns. Mit Mollie Connect entscheidet `testmode`, ob er im Test- oder Live-Bereich liegt.
 */
export async function createMollieCustomer(
  access: MollieAccess,
  input: { test: boolean; name: string; email: string },
): Promise<string> {
  const body = await request(access.token, "/customers", {
    method: "POST",
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      locale: "de_DE",
      ...(access.oauth ? { testmode: input.test } : {}),
    }),
  });
  if (!/^cst_[A-Za-z0-9]+$/.test(body.id)) throw new MollieError("Mollie: unerwartete Kunden-ID");
  return body.id;
}

/** 5480 → "54.80" */
function amount(cents: number) {
  return { currency: "EUR", value: (cents / 100).toFixed(2) };
}

export function createMolliePayment(
  access: MollieAccess,
  input: {
    /** Testbestellung (Shop im Entwurf) – mit Mollie Connect als Testzahlung */
    test: boolean;
    orderId: string;
    number: number;
    total: number;
    shopName: string;
    redirectUrl: string;
    webhookUrl: string | null;
    /** Abo: erste Zahlung mit Mandat für spätere Abbuchungen (`sequenceType: "first"`) */
    customerId?: string | null;
  },
): Promise<MolliePayment> {
  return call(access.token, "/payments", {
    method: "POST",
    body: JSON.stringify({
      // Mollie Connect: Profil ist Pflicht, Test oder live entscheidet die Zahlung selbst
      ...(access.oauth ? { profileId: access.profileId, testmode: input.test } : {}),
      amount: amount(input.total),
      description: `${input.shopName} – Bestellung ${input.number}`,
      redirectUrl: input.redirectUrl,
      cancelUrl: input.redirectUrl,
      // Lokal erreicht Mollie uns nicht; dann holt die Rückkehrseite den Status ab
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      locale: "de_DE",
      metadata: { orderId: input.orderId },
      // Mollie bietet dann nur Zahlarten an, die ein Mandat liefern (Karte, PayPal, SEPA)
      ...(input.customerId ? { customerId: input.customerId, sequenceType: "first" } : {}),
    }),
  });
}

/**
 * Zahlungsart ändern im Kundenportal (Sprint S4): erste Zahlung über den Kleinstbetrag
 * (`MANDATE_AMOUNT`) mit Mollie-Kunde – daraus entsteht das neue Mandat. Erstattet wird danach
 * automatisch (Worker der Admin-App).
 */
export function createMandatePayment(
  access: MollieAccess,
  input: {
    test: boolean;
    customerId: string;
    contractNumber: number;
    amount: number;
    shopName: string;
    redirectUrl: string;
    webhookUrl: string | null;
  },
): Promise<MolliePayment> {
  return call(access.token, "/payments", {
    method: "POST",
    body: JSON.stringify({
      ...(access.oauth ? { profileId: access.profileId, testmode: input.test } : {}),
      amount: amount(input.amount),
      description: `${input.shopName} – Zahlungsart für Abo ${input.contractNumber} (wird erstattet)`,
      redirectUrl: input.redirectUrl,
      cancelUrl: input.redirectUrl,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      locale: "de_DE",
      metadata: { contractNumber: input.contractNumber, purpose: "mandate" },
      customerId: input.customerId,
      sequenceType: "first",
    }),
  });
}

export function getMolliePayment(
  access: MollieAccess,
  id: string,
  test: boolean,
): Promise<MolliePayment> {
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) throw new MollieError("Ungültige Zahlungs-ID");
  return call(access.token, `/payments/${id}${access.oauth && test ? "?testmode=true" : ""}`);
}

/** Webhook nur, wenn Mollie die Adresse erreichen kann */
export function publicWebhookUrl(origin: string): string | null {
  const host = new URL(origin).hostname;
  return host === "localhost" || host.endsWith(".localhost") ? null : `${origin}/zahlung/mollie`;
}
