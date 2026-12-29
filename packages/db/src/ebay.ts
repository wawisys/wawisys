import { createHash, createVerify } from "node:crypto";
import type { Address } from "./schema/customers.js";

/*
 * eBay-Anbindung (Phase N, docs/MARKTPLAETZE.md). Ohne SDK, nur die Aufrufe, die wawisys braucht.
 * Quellen: die OpenAPI-Beschreibungen von eBay (developer.ebay.com/develop/api/spec/…:
 * Inventory, Fulfillment, Taxonomy, Account, Notification) und eBays Leitfaden zur Pflicht-
 * Benachrichtigung bei Kontolöschungen. Eine wawisys-Installation hat einen eBay-Schlüsselsatz
 * (Env), jede Firma verbindet ihr eigenes eBay-Konto per OAuth.
 */

export type EbayEnvironment = "production" | "sandbox";

export interface EbayUrls {
  /** https://api.ebay.com – Inventory, Account, Taxonomy, Notification, Token */
  api: string;
  /** https://apiz.ebay.com – Fulfillment, Identity */
  apiz: string;
  /** https://auth.ebay.com – Zustimmungsseite */
  auth: string;
}

export const EBAY_URLS: Record<EbayEnvironment, EbayUrls> = {
  production: {
    api: "https://api.ebay.com",
    apiz: "https://apiz.ebay.com",
    auth: "https://auth.ebay.com",
  },
  sandbox: {
    api: "https://api.sandbox.ebay.com",
    apiz: "https://apiz.sandbox.ebay.com",
    auth: "https://auth.sandbox.ebay.com",
  },
};

export interface EbayConfig {
  clientId: string;
  clientSecret: string;
  /** RuName: eBays Name für die Rücksprung-Adresse, gilt als redirect_uri */
  ruName: string;
  urls: EbayUrls;
  /** Für Tests ein Nachbau */
  fetch?: typeof fetch;
}

export const EBAY_MARKETPLACE = "EBAY_DE";
export const EBAY_CURRENCY = "EUR";

const SCOPE = "https://api.ebay.com/oauth/api_scope";
/** Rechte, die wawisys beim Verbinden anfragt */
export const EBAY_SCOPES = [
  SCOPE,
  `${SCOPE}/sell.inventory`,
  `${SCOPE}/sell.account`,
  `${SCOPE}/sell.fulfillment`,
  `${SCOPE}/commerce.identity.readonly`,
];

const TIMEOUT_MS = 20_000;

/** Fehler bei eBay – Text ist für den Händler gedacht */
export class EbayError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly errorIds: number[] = [],
  ) {
    super(message);
  }
}
/** Zugang abgelaufen oder widerrufen: neu verbinden */
export class EbayAuthError extends EbayError {}

/* ---------- Anmeldung ---------- */

/** Zustimmungsseite bei eBay; zurück kommt der Händler mit code und state */
export function ebayConsentUrl(config: EbayConfig, state: string): string {
  const url = new URL("/oauth2/authorize", config.urls.auth);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.ruName,
    response_type: "code",
    scope: EBAY_SCOPES.join(" "),
    state,
  }).toString();
  return url.toString();
}

export interface EbayTokens {
  accessToken: string;
  /** Sekunden */
  expiresIn: number;
  refreshToken?: string;
  refreshTokenExpiresIn?: number;
}

async function tokenRequest(config: EbayConfig, body: Record<string, string>): Promise<EbayTokens> {
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  const response = await (config.fetch ?? fetch)(
    new URL("/identity/v1/oauth2/token", config.urls.api),
    {
      method: "POST",
      headers: {
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_token_expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    const text = data.error_description || data.error || `HTTP ${response.status}`;
    if (data.error === "invalid_grant" || response.status === 401)
      throw new EbayAuthError(`eBay hat den Zugang abgelehnt (${text}). Bitte neu verbinden.`);
    throw new EbayError(`eBay-Anmeldung fehlgeschlagen: ${text}`, response.status);
  }
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? 7200,
    ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
    ...(data.refresh_token_expires_in
      ? { refreshTokenExpiresIn: data.refresh_token_expires_in }
      : {}),
  };
}

/** Code von der Zustimmungsseite gegen Tokens tauschen */
export function ebayExchangeCode(config: EbayConfig, code: string): Promise<EbayTokens> {
  return tokenRequest(config, {
    grant_type: "authorization_code",
    code,
    redirect_uri: config.ruName,
  });
}

/** Neues Zugangs-Token (2 Stunden) aus dem Erneuerungs-Token */
export function ebayRefresh(config: EbayConfig, refreshToken: string): Promise<EbayTokens> {
  return tokenRequest(config, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: EBAY_SCOPES.join(" "),
  });
}

/** Token der App selbst (ohne Händler) – für den öffentlichen Schlüssel der Benachrichtigungen */
export function ebayAppToken(config: EbayConfig): Promise<EbayTokens> {
  return tokenRequest(config, { grant_type: "client_credentials", scope: SCOPE });
}

/* ---------- Aufrufe ---------- */

interface EbayErrorBody {
  errors?: { errorId?: number; message?: string; longMessage?: string }[];
}

/** Fehlertext aus der Antwort von eBay, verständlich und ohne Technik-Präfix */
export function ebayErrorText(body: unknown, status: number): string {
  const errors = (body as EbayErrorBody | null)?.errors ?? [];
  const texts = [...new Set(errors.map((e) => e.longMessage || e.message).filter(Boolean))];
  return texts.length > 0 ? texts.join(" ") : `HTTP ${status}`;
}

export interface EbayCall {
  config: EbayConfig;
  token: string;
}

async function call<T>(
  { config, token }: EbayCall,
  method: "GET" | "POST" | "PUT" | "DELETE",
  host: "api" | "apiz",
  path: string,
  body?: unknown,
): Promise<{ status: number; data: T | null; location: string | null }> {
  const response = await (config.fetch ?? fetch)(new URL(path, config.urls[host]), {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "accept-language": "de-DE",
      "content-language": "de-DE",
      "x-ebay-c-marketplace-id": EBAY_MARKETPLACE,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (response.status === 401)
    throw new EbayAuthError("Der eBay-Zugang ist abgelaufen. Bitte neu verbinden.", 401);
  if (!response.ok) {
    const ids = ((data as EbayErrorBody | null)?.errors ?? [])
      .map((e) => e.errorId)
      .filter((id): id is number => typeof id === "number");
    throw new EbayError(`eBay: ${ebayErrorText(data, response.status)}`, response.status, ids);
  }
  return {
    status: response.status,
    data: data as T | null,
    location: response.headers.get("location"),
  };
}

/** Wer ist verbunden? (Identity API) */
export async function ebayUser(c: EbayCall): Promise<{ userId: string; username: string }> {
  const { data } = await call<{ userId?: string; username?: string }>(
    c,
    "GET",
    "apiz",
    "/commerce/identity/v1/user/",
  );
  if (!data?.userId) throw new EbayError("eBay hat kein Nutzerkonto genannt.");
  return { userId: data.userId, username: data.username ?? "" };
}

export interface EbayPolicy {
  id: string;
  name: string;
}

export interface EbayPolicies {
  fulfillment: EbayPolicy[];
  payment: EbayPolicy[];
  return: EbayPolicy[];
}

/** Geschäftsrichtlinien für EBAY_DE (Account API) */
export async function ebayPolicies(c: EbayCall): Promise<EbayPolicies> {
  const q = `?marketplace_id=${EBAY_MARKETPLACE}`;
  const [f, p, r] = await Promise.all([
    call<{ fulfillmentPolicies?: { fulfillmentPolicyId: string; name: string }[] }>(
      c,
      "GET",
      "api",
      `/sell/account/v1/fulfillment_policy${q}`,
    ),
    call<{ paymentPolicies?: { paymentPolicyId: string; name: string }[] }>(
      c,
      "GET",
      "api",
      `/sell/account/v1/payment_policy${q}`,
    ),
    call<{ returnPolicies?: { returnPolicyId: string; name: string }[] }>(
      c,
      "GET",
      "api",
      `/sell/account/v1/return_policy${q}`,
    ),
  ]);
  return {
    fulfillment: (f.data?.fulfillmentPolicies ?? []).map((x) => ({
      id: x.fulfillmentPolicyId,
      name: x.name,
    })),
    payment: (p.data?.paymentPolicies ?? []).map((x) => ({ id: x.paymentPolicyId, name: x.name })),
    return: (r.data?.returnPolicies ?? []).map((x) => ({ id: x.returnPolicyId, name: x.name })),
  };
}

/** Geschäftsrichtlinien einschalten – Voraussetzung der Inventory API; schon an = kein Fehler */
export async function ebayOptInPolicies(c: EbayCall): Promise<void> {
  try {
    await call(c, "POST", "api", "/sell/account/v1/program/opt_in", {
      programType: "SELLING_POLICY_MANAGEMENT",
    });
  } catch (error) {
    if (error instanceof EbayError && error.status === 409) return;
    if (error instanceof EbayAuthError) throw error;
    // Schon angemeldet meldet eBay je nach Konto unterschiedlich – die Richtlinien prüfen wir danach
  }
}

export interface EbayLocationAddress {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
}

/** Standort (Versandort) anlegen, falls es ihn noch nicht gibt */
export async function ebayEnsureLocation(
  c: EbayCall,
  key: string,
  address: EbayLocationAddress,
): Promise<void> {
  try {
    await call(c, "GET", "api", `/sell/inventory/v1/location/${encodeURIComponent(key)}`);
    return;
  } catch (error) {
    if (!(error instanceof EbayError) || error.status !== 404) throw error;
  }
  await call(c, "POST", "api", `/sell/inventory/v1/location/${encodeURIComponent(key)}`, {
    name: address.name,
    locationTypes: ["WAREHOUSE"],
    merchantLocationStatus: "ENABLED",
    phone: address.phone,
    location: {
      address: {
        addressLine1: address.street,
        postalCode: address.postalCode,
        city: address.city,
        stateOrProvince: address.city,
        country: address.country,
      },
    },
  });
}

export interface EbayCategory {
  id: string;
  name: string;
  /** Pfad, z. B. „Haushalt › Küche › Kaffee“ */
  path: string;
}

/** Kategorie-Vorschläge zum Titel (Taxonomy API, Baum von EBAY_DE) */
export async function ebayCategorySuggestions(c: EbayCall, q: string): Promise<EbayCategory[]> {
  const tree = await call<{ categoryTreeId?: string }>(
    c,
    "GET",
    "api",
    `/commerce/taxonomy/v1/get_default_category_tree_id?marketplace_id=${EBAY_MARKETPLACE}`,
  );
  const treeId = tree.data?.categoryTreeId;
  if (!treeId) throw new EbayError("eBay hat keinen Kategoriebaum genannt.");
  const { data } = await call<{
    categorySuggestions?: {
      category: { categoryId: string; categoryName: string };
      categoryTreeNodeAncestors?: { categoryName: string; categoryTreeNodeLevel?: number }[];
    }[];
  }>(
    c,
    "GET",
    "api",
    `/commerce/taxonomy/v1/category_tree/${treeId}/get_category_suggestions?q=${encodeURIComponent(q.slice(0, 350))}`,
  );
  return (data?.categorySuggestions ?? []).slice(0, 10).map((s) => {
    const ancestors = [...(s.categoryTreeNodeAncestors ?? [])]
      .sort((a, b) => (a.categoryTreeNodeLevel ?? 0) - (b.categoryTreeNodeLevel ?? 0))
      .map((a) => a.categoryName);
    return {
      id: s.category.categoryId,
      name: s.category.categoryName,
      path: [...ancestors, s.category.categoryName].join(" › "),
    };
  });
}

export async function ebayPutInventoryItem(c: EbayCall, sku: string, item: unknown): Promise<void> {
  await call(c, "PUT", "api", `/sell/inventory/v1/inventory_item/${encodeURIComponent(sku)}`, item);
}

/** Angebot zu einer SKU auf EBAY_DE, falls es schon eines gibt */
export async function ebayFindOffer(c: EbayCall, sku: string): Promise<string | null> {
  try {
    const { data } = await call<{ offers?: { offerId: string; marketplaceId: string }[] }>(
      c,
      "GET",
      "api",
      `/sell/inventory/v1/offer?sku=${encodeURIComponent(sku)}&marketplace_id=${EBAY_MARKETPLACE}`,
    );
    return data?.offers?.find((o) => o.marketplaceId === EBAY_MARKETPLACE)?.offerId ?? null;
  } catch (error) {
    // Keine Angebote zur SKU meldet eBay als Fehler 404
    if (error instanceof EbayError && error.status === 404) return null;
    throw error;
  }
}

export async function ebayCreateOffer(c: EbayCall, offer: unknown): Promise<string> {
  const { data } = await call<{ offerId?: string }>(
    c,
    "POST",
    "api",
    "/sell/inventory/v1/offer",
    offer,
  );
  if (!data?.offerId) throw new EbayError("eBay hat kein Angebot angelegt.");
  return data.offerId;
}

export async function ebayUpdateOffer(c: EbayCall, offerId: string, offer: unknown): Promise<void> {
  await call(c, "PUT", "api", `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`, offer);
}

export async function ebayPublishOffer(c: EbayCall, offerId: string): Promise<string> {
  const { data } = await call<{ listingId?: string }>(
    c,
    "POST",
    "api",
    `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/publish`,
  );
  if (!data?.listingId) throw new EbayError("eBay hat das Angebot nicht veröffentlicht.");
  return data.listingId;
}

export async function ebayWithdrawOffer(c: EbayCall, offerId: string): Promise<void> {
  await call(c, "POST", "api", `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}/withdraw`);
}

/** Angebot löschen (z. B. eine Variante verlässt die Gruppe); fehlt es schon, ist das kein Fehler */
export async function ebayDeleteOffer(c: EbayCall, offerId: string): Promise<void> {
  try {
    await call(c, "DELETE", "api", `/sell/inventory/v1/offer/${encodeURIComponent(offerId)}`);
  } catch (error) {
    if (error instanceof EbayError && error.status === 404) return;
    throw error;
  }
}

/* ---------- Variantengruppen (ein Angebot mit Auswahl, z. B. Größe) ---------- */

export async function ebayPutInventoryGroup(
  c: EbayCall,
  groupKey: string,
  group: unknown,
): Promise<void> {
  await call(
    c,
    "PUT",
    "api",
    `/sell/inventory/v1/inventory_item_group/${encodeURIComponent(groupKey)}`,
    group,
  );
}

/** Alle Angebote der Gruppe als ein Angebot veröffentlichen – auch nach jeder Änderung */
export async function ebayPublishGroup(c: EbayCall, groupKey: string): Promise<string> {
  const { data } = await call<{ listingId?: string }>(
    c,
    "POST",
    "api",
    "/sell/inventory/v1/offer/publish_by_inventory_item_group",
    { inventoryItemGroupKey: groupKey, marketplaceId: EBAY_MARKETPLACE },
  );
  if (!data?.listingId) throw new EbayError("eBay hat die Variantengruppe nicht veröffentlicht.");
  return data.listingId;
}

export async function ebayWithdrawGroup(c: EbayCall, groupKey: string): Promise<void> {
  await call(c, "POST", "api", "/sell/inventory/v1/offer/withdraw_by_inventory_item_group", {
    inventoryItemGroupKey: groupKey,
    marketplaceId: EBAY_MARKETPLACE,
  });
}

export interface EbayPriceQuantity {
  sku: string;
  offerId: string;
  quantity: number;
  /** Cent brutto */
  price: number;
}

/** Ergebnis je SKU: null = übernommen, sonst Fehlertext */
export type EbayBulkResult = Map<string, string | null>;

/**
 * Bestand und Preis für bis zu 25 Artikel (bulkUpdatePriceQuantity). Die Menge gilt auf beiden
 * Ebenen – Artikel (shipToLocationAvailability) und Angebot (availableQuantity) –, sonst zählt
 * bei eBay die kleinere.
 */
export async function ebayBulkPriceQuantity(
  c: EbayCall,
  items: EbayPriceQuantity[],
): Promise<EbayBulkResult> {
  if (items.length > 25) throw new Error("Höchstens 25 Artikel je Aufruf");
  const { data } = await call<{
    responses?: { sku?: string; offerId?: string; statusCode?: number; errors?: unknown[] }[];
  }>(c, "POST", "api", "/sell/inventory/v1/bulk_update_price_quantity", {
    requests: items.map((i) => ({
      sku: i.sku,
      shipToLocationAvailability: { quantity: i.quantity },
      offers: [{ offerId: i.offerId, availableQuantity: i.quantity, price: ebayAmount(i.price) }],
    })),
  });
  const result: EbayBulkResult = new Map();
  for (const item of items) result.set(item.sku, null);
  for (const r of data?.responses ?? []) {
    if (!r.sku) continue;
    if (r.statusCode && r.statusCode >= 400)
      result.set(r.sku, `eBay: ${ebayErrorText({ errors: r.errors }, r.statusCode)}`);
  }
  return result;
}

/** Bestellungen, geändert seit `since` (Fulfillment API getOrders), alle Seiten */
export async function ebayOrdersSince(
  c: EbayCall,
  since: Date,
  until = new Date(),
): Promise<EbayOrder[]> {
  const filter = `lastmodifieddate:[${since.toISOString()}..${until.toISOString()}]`;
  const orders: EbayOrder[] = [];
  for (let offset = 0; offset < 10_000; offset += 200) {
    const { data } = await call<{ orders?: EbayOrder[]; total?: number }>(
      c,
      "GET",
      "apiz",
      `/sell/fulfillment/v1/order?filter=${encodeURIComponent(filter)}&limit=200&offset=${offset}`,
    );
    const page = data?.orders ?? [];
    orders.push(...page);
    if (page.length < 200 || orders.length >= (data?.total ?? 0)) break;
  }
  return orders;
}

/** Eine Bestellung (getOrder) – für die Positionsnummern beim Versand */
export async function ebayOrder(c: EbayCall, orderId: string): Promise<EbayOrder> {
  const { data } = await call<EbayOrder>(
    c,
    "GET",
    "apiz",
    `/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}`,
  );
  if (!data?.orderId) throw new EbayError(`eBay kennt die Bestellung ${orderId} nicht.`);
  return data;
}

/** Versand melden, mit Sendungsnummer falls vorhanden (createShippingFulfillment) */
export async function ebayShip(
  c: EbayCall,
  orderId: string,
  shipment: {
    lineItems: { lineItemId: string; quantity: number }[];
    /** Ohne Sendungsnummer meldet wawisys nur „versendet“ */
    carrierCode: string | null;
    trackingNumber: string | null;
    shippedAt: Date;
  },
): Promise<void> {
  await call(
    c,
    "POST",
    "apiz",
    `/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}/shipping_fulfillment`,
    {
      lineItems: shipment.lineItems,
      shippedDate: shipment.shippedAt.toISOString(),
      ...(shipment.trackingNumber && shipment.carrierCode
        ? { shippingCarrierCode: shipment.carrierCode, trackingNumber: shipment.trackingNumber }
        : {}),
    },
  );
}

/** Öffentlicher Schlüssel zu einer Benachrichtigung (Notification API getPublicKey) */
export async function ebayPublicKey(
  c: EbayCall,
  keyId: string,
): Promise<{ key: string; algorithm: string; digest: string }> {
  const { data } = await call<{ key?: string; algorithm?: string; digest?: string }>(
    c,
    "GET",
    "api",
    `/commerce/notification/v1/public_key/${encodeURIComponent(keyId)}`,
  );
  if (!data?.key) throw new EbayError("eBay hat keinen Schlüssel geliefert.");
  return { key: data.key, algorithm: data.algorithm ?? "", digest: data.digest ?? "" };
}

/* ---------- Kontolöschung (Pflicht für jede eBay-App) ---------- */

/**
 * Antwort auf die Prüfung des Endpunkts: SHA-256 (hex) über challengeCode + verificationToken +
 * endpoint, in genau dieser Reihenfolge.
 */
export function ebayChallengeResponse(
  challengeCode: string,
  verificationToken: string,
  endpoint: string,
): string {
  return createHash("sha256")
    .update(challengeCode)
    .update(verificationToken)
    .update(endpoint)
    .digest("hex");
}

/** Kopf X-EBAY-SIGNATURE: Base64 über JSON mit alg, kid, signature, digest */
export function parseEbaySignature(
  header: string,
): { kid: string; signature: string; digest: string; alg: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (typeof parsed.kid !== "string" || typeof parsed.signature !== "string") return null;
    return {
      kid: parsed.kid,
      signature: parsed.signature,
      digest: typeof parsed.digest === "string" ? parsed.digest : "",
      alg: typeof parsed.alg === "string" ? parsed.alg : "",
    };
  } catch {
    return null;
  }
}

/** eBay liefert den Schlüssel als PEM ohne Zeilenumbrüche nach Kopf und vor Fuß */
export function ebayPem(key: string): string {
  return key
    .replace(/-----BEGIN PUBLIC KEY-----\s*/, "-----BEGIN PUBLIC KEY-----\n")
    .replace(/\s*-----END PUBLIC KEY-----/, "\n-----END PUBLIC KEY-----");
}

/**
 * Signatur einer Benachrichtigung prüfen – wie eBays eigenes Node-SDK: ECDSA mit SHA-1 über die
 * Nachricht als JSON (event-notification-nodejs-sdk, lib/validator.js).
 */
export function verifyEbaySignature(
  rawBody: string,
  signature: string,
  publicKey: string,
): boolean {
  try {
    const message = JSON.stringify(JSON.parse(rawBody));
    return createVerify("sha1").update(message).verify(ebayPem(publicKey), signature, "base64");
  } catch {
    return false;
  }
}

export interface EbayDeletion {
  username: string;
  userId: string;
}

/** Inhalt einer Benachrichtigung MARKETPLACE_ACCOUNT_DELETION */
export function parseEbayDeletion(rawBody: string): EbayDeletion | null {
  try {
    const body = JSON.parse(rawBody) as {
      metadata?: { topic?: string };
      notification?: { data?: { username?: string; userId?: string } };
    };
    if (body.metadata?.topic !== "MARKETPLACE_ACCOUNT_DELETION") return null;
    const data = body.notification?.data;
    if (!data?.userId && !data?.username) return null;
    return { username: data.username ?? "", userId: data.userId ?? "" };
  } catch {
    return null;
  }
}

/* ---------- Beträge, Versanddienste ---------- */

export function ebayAmount(cents: number): { value: string; currency: string } {
  return { value: (cents / 100).toFixed(2), currency: EBAY_CURRENCY };
}

/** „12.34“ EUR → 1234 Cent; andere Währungen kennt wawisys nicht */
export function centsFromEbay(amount: { value?: string; currency?: string } | undefined): number {
  if (!amount?.value) return 0;
  if (amount.currency && amount.currency !== EBAY_CURRENCY)
    throw new EbayError(`Bestellung in ${amount.currency} – wawisys rechnet nur in Euro.`);
  const cents = Math.round(Number(amount.value) * 100);
  if (!Number.isFinite(cents)) throw new EbayError(`Unlesbarer Betrag „${amount.value}“.`);
  return cents;
}

/**
 * Versanddienst in wawisys → Code bei eBay (Liste ShippingCarrierCodeTypes). Unbekannt: „Other“
 * mag eBay nicht für die Sendungsverfolgung – dann melden wir ohne Nummer nichts.
 */
const CARRIER_CODES: Record<string, string> = {
  dhl: "DHL",
  post: "DeutschePost",
  dpd: "DPD",
  hermes: "Hermes",
  gls: "GLS",
  ups: "UPS",
};

export function ebayCarrier(carrier: string | null): string | null {
  return carrier ? (CARRIER_CODES[carrier] ?? null) : null;
}

/* ---------- Angebote ---------- */

export interface EbayListingInput {
  sku: string;
  title: string;
  /** Beschreibung (Text oder einfaches HTML) */
  description: string;
  ean: string | null;
  imageUrls: string[];
  aspects: Record<string, string[]>;
  quantity: number;
  /** Cent brutto */
  price: number;
  categoryId: string;
  merchantLocationKey: string;
  fulfillmentPolicyId: string;
  paymentPolicyId: string;
  returnPolicyId: string;
  /** Gewicht in Gramm, falls bekannt */
  weight: number | null;
}

export const EBAY_TITLE_MAX = 80;
export const EBAY_IMAGES_MAX = 24;

/** Was fehlt, bevor ein Angebot zu eBay darf? Leere Liste = alles da */
export function ebayListingProblems(input: EbayListingInput): string[] {
  const problems: string[] = [];
  if (!input.title.trim()) problems.push("Der Titel fehlt.");
  if (input.title.length > EBAY_TITLE_MAX)
    problems.push(`Der Titel ist länger als ${EBAY_TITLE_MAX} Zeichen.`);
  if (!input.description.trim()) problems.push("Die Beschreibung fehlt.");
  if (input.imageUrls.length === 0) problems.push("eBay braucht mindestens ein Bild.");
  if (!input.categoryId) problems.push("Bitte eine eBay-Kategorie wählen.");
  if (!input.merchantLocationKey) problems.push("Der Versandort bei eBay fehlt.");
  if (!input.fulfillmentPolicyId || !input.paymentPolicyId || !input.returnPolicyId)
    problems.push("Bitte unter Einstellungen → Marktplätze die eBay-Richtlinien wählen.");
  if (input.price <= 0) problems.push("Der Preis muss größer als 0 sein.");
  return problems;
}

/** Artikel für createOrReplaceInventoryItem */
export function ebayInventoryItem(input: EbayListingInput): Record<string, unknown> {
  return {
    condition: "NEW",
    availability: { shipToLocationAvailability: { quantity: Math.max(0, input.quantity) } },
    product: {
      title: input.title.slice(0, EBAY_TITLE_MAX),
      description: input.description,
      imageUrls: input.imageUrls.slice(0, EBAY_IMAGES_MAX),
      ...(Object.keys(input.aspects).length > 0 ? { aspects: input.aspects } : {}),
      ...(input.ean ? { ean: [input.ean] } : {}),
    },
    ...(input.weight
      ? { packageWeightAndSize: { weight: { value: input.weight, unit: "GRAM" } } }
      : {}),
  };
}

/** Angebot für createOffer/updateOffer: Festpreis auf EBAY_DE */
export function ebayOffer(input: EbayListingInput): Record<string, unknown> {
  return {
    sku: input.sku,
    marketplaceId: EBAY_MARKETPLACE,
    format: "FIXED_PRICE",
    availableQuantity: Math.max(0, input.quantity),
    categoryId: input.categoryId,
    listingDescription: input.description,
    listingDuration: "GTC",
    merchantLocationKey: input.merchantLocationKey,
    includeCatalogProductDetails: true,
    listingPolicies: {
      fulfillmentPolicyId: input.fulfillmentPolicyId,
      paymentPolicyId: input.paymentPolicyId,
      returnPolicyId: input.returnPolicyId,
    },
    pricingSummary: { price: ebayAmount(input.price) },
  };
}

export interface EbayGroupInput {
  /** inventoryItemGroupKey – bei wawisys die Artikel-ID */
  groupKey: string;
  title: string;
  description: string;
  /** Bilder des Artikels (ohne Variantenbilder) */
  imageUrls: string[];
  /** Gemeinsame Merkmale, z. B. Marke */
  aspects: Record<string, string[]>;
  /** Optionen des Artikels in ihrer Reihenfolge, z. B. ["Größe"] */
  options: string[];
  variants: { sku: string; optionValues: Record<string, string>; imageUrls: string[] }[];
}

/** Was fehlt, bevor eine Gruppe zu eBay darf? */
export function ebayGroupProblems(input: EbayGroupInput): string[] {
  const problems: string[] = [];
  if (input.variants.length === 0) problems.push("Bitte mindestens eine Variante anhaken.");
  if (input.options.length === 0)
    problems.push("Der Artikel hat keine Optionen wie Größe oder Farbe.");
  const combos = input.variants.map((v) =>
    input.options.map((o) => v.optionValues[o] ?? "").join("|"),
  );
  if (combos.some((c, i) => combos.indexOf(c) !== i))
    problems.push("Zwei Varianten haben dieselben Optionen – eBay kann sie nicht unterscheiden.");
  if (input.variants.some((v) => input.options.some((o) => !v.optionValues[o])))
    problems.push("Jede Variante braucht einen Wert für jede Option.");
  return problems;
}

/**
 * Merkmale einer Variante in der Gruppe: die gemeinsamen plus ihre Optionen (z. B. Größe: S).
 * Optionen gehen vor gleichnamigen gemeinsamen Merkmalen.
 */
export function ebayVariantAspects(
  aspects: Record<string, string[]>,
  options: string[],
  optionValues: Record<string, string>,
): Record<string, string[]> {
  const out = { ...aspects };
  for (const option of options) if (optionValues[option]) out[option] = [optionValues[option]];
  return out;
}

/** Gruppe für createOrReplaceInventoryItemGroup */
export function ebayInventoryGroup(input: EbayGroupInput): Record<string, unknown> {
  const specifications = input.options.map((name) => ({
    name,
    values: [...new Set(input.variants.map((v) => v.optionValues[name]!).filter(Boolean))],
  }));
  // Haben Varianten eigene Bilder, wechselt eBay das Bild mit der ersten Option (z. B. Farbe)
  const own = input.variants.some((v) => v.imageUrls.length > 0);
  const variantImages = input.variants.flatMap((v) => v.imageUrls);
  return {
    title: input.title.slice(0, EBAY_TITLE_MAX),
    description: input.description,
    imageUrls: [...new Set([...input.imageUrls, ...variantImages])].slice(0, EBAY_IMAGES_MAX),
    ...(Object.keys(input.aspects).length > 0 ? { aspects: input.aspects } : {}),
    variantSKUs: input.variants.map((v) => v.sku),
    variesBy: {
      specifications,
      ...(own ? { aspectsImageVariesBy: [input.options[0]] } : {}),
    },
  };
}

/** „Marke: Acme\nFarbe: Rot, Blau“ → { Marke: ["Acme"], Farbe: ["Rot", "Blau"] } */
export function parseAspects(text: string): Record<string, string[]> | string {
  const aspects: Record<string, string[]> = {};
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf(":");
    if (at < 1) return `Zeile ${i + 1}: bitte „Merkmal: Wert“ schreiben.`;
    const name = line.slice(0, at).trim();
    const values = line
      .slice(at + 1)
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 0) return `Zeile ${i + 1}: Wert fehlt.`;
    if (name.length > 65) return `Zeile ${i + 1}: Merkmal ist zu lang.`;
    aspects[name] = [...(aspects[name] ?? []), ...values];
  }
  return aspects;
}

export function formatAspects(aspects: Record<string, string[]>): string {
  return Object.entries(aspects)
    .map(([name, values]) => `${name}: ${values.join(", ")}`)
    .join("\n");
}

/* ---------- Bestellungen ---------- */

interface EbayAmountValue {
  value?: string;
  currency?: string;
}

interface EbayContact {
  fullName?: string;
  companyName?: string;
  email?: string;
  contactAddress?: {
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    postalCode?: string;
    countryCode?: string;
  };
  primaryPhone?: { phoneNumber?: string };
}

/** Die Felder einer eBay-Bestellung, die wawisys liest (Fulfillment API, Typ Order) */
export interface EbayOrder {
  orderId: string;
  creationDate?: string;
  lastModifiedDate?: string;
  orderPaymentStatus?: string;
  orderFulfillmentStatus?: string;
  cancelStatus?: { cancelState?: string };
  buyer?: { username?: string; buyerRegistrationAddress?: EbayContact };
  buyerCheckoutNotes?: string;
  pricingSummary?: {
    priceSubtotal?: EbayAmountValue;
    deliveryCost?: EbayAmountValue;
    deliveryDiscount?: EbayAmountValue;
    total?: EbayAmountValue;
  };
  fulfillmentStartInstructions?: { shippingStep?: { shipTo?: EbayContact } }[];
  lineItems?: {
    lineItemId: string;
    sku?: string;
    title?: string;
    quantity?: number;
    lineItemCost?: EbayAmountValue;
    discountedLineItemCost?: EbayAmountValue;
  }[];
}

export interface MarketplaceOrderLine {
  lineItemId: string;
  sku: string;
  title: string;
  quantity: number;
  /** Cent brutto für die ganze Zeile, nach Rabatt bei eBay */
  lineTotal: number;
}

/** Bestellung eines Marktplatzes, wie wawisys sie anlegt */
export interface MarketplaceOrder {
  orderId: string;
  createdAt: Date;
  buyer: string;
  email: string;
  phone: string | null;
  billingAddress: Address;
  shippingAddress: Address;
  note: string;
  lines: MarketplaceOrderLine[];
  /** Cent brutto */
  shippingCost: number;
}

/** Wie wawisys eine eBay-Bestellung behandelt */
export type EbayOrderState = "import" | "wait" | "cancelled";

export function ebayOrderState(order: EbayOrder): EbayOrderState {
  if (order.cancelStatus?.cancelState === "CANCELED") return "cancelled";
  // Erst bezahlt anlegen – eBay zieht das Geld ein (Managed Payments)
  if (order.orderPaymentStatus !== "PAID") return "wait";
  return "import";
}

function addressOf(contact: EbayContact | undefined, fallbackName: string): Address {
  const a = contact?.contactAddress ?? {};
  return {
    name: contact?.fullName?.trim() || fallbackName,
    ...(contact?.companyName ? { company: contact.companyName } : {}),
    street: a.addressLine1 ?? "",
    ...(a.addressLine2 ? { street2: a.addressLine2 } : {}),
    postalCode: a.postalCode ?? "",
    city: a.city ?? "",
    country: a.countryCode ?? "DE",
  };
}

/** eBay-Bestellung → Bestellung in wawisys (Beträge in Cent brutto) */
export function normalizeEbayOrder(order: EbayOrder): MarketplaceOrder {
  const username = order.buyer?.username ?? "";
  const shipTo = order.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo;
  const registration = order.buyer?.buyerRegistrationAddress;
  const shippingAddress = addressOf(shipTo ?? registration, username || "eBay-Käufer");
  const delivery =
    centsFromEbay(order.pricingSummary?.deliveryCost) -
    Math.abs(centsFromEbay(order.pricingSummary?.deliveryDiscount));
  return {
    orderId: order.orderId,
    createdAt: new Date(order.creationDate ?? Date.now()),
    buyer: username,
    email: (shipTo?.email || registration?.email || "").toLowerCase(),
    phone: shipTo?.primaryPhone?.phoneNumber ?? registration?.primaryPhone?.phoneNumber ?? null,
    billingAddress: registration?.contactAddress
      ? addressOf(registration, shippingAddress.name)
      : shippingAddress,
    shippingAddress,
    note: order.buyerCheckoutNotes ?? "",
    lines: (order.lineItems ?? []).map((l) => ({
      lineItemId: l.lineItemId,
      sku: l.sku ?? "",
      title: l.title ?? "",
      quantity: l.quantity ?? 1,
      lineTotal: centsFromEbay(l.discountedLineItemCost ?? l.lineItemCost),
    })),
    shippingCost: Math.max(0, delivery),
  };
}
