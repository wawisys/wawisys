import type { MarketplaceOrder, MarketplaceOrderLine } from "./ebay.js";
import type { Address } from "./schema/customers.js";

/*
 * Amazon-Anbindung (Phase N, Sprints N5–N7, docs/MARKTPLAETZE.md). Ohne SDK, nur die Aufrufe, die
 * wawisys braucht. Quellen: Amazons API-Modelle (github.com/amzn/selling-partner-api-models:
 * Orders 2026-01-01 und v0 für die Versandbestätigung, Listings Items 2021-08-01, Catalog Items
 * 2022-04-01, Sellers v1) und die SP-API-Doku (developer-docs.amazon.com/sp-api: Website-
 * Freigabe, Anmeldung mit Login with Amazon, Angebote auf vorhandene Produkte).
 *
 * Eine wawisys-Installation hat eine Amazon-App (Env), jede Firma gibt sie für ihr eigenes
 * Verkäuferkonto frei. Seit Oktober 2023 braucht die SP-API keine AWS-Signatur mehr, nur das
 * LWA-Zugangs-Token im Kopf x-amz-access-token. Adressen in Orders 2026-01-01 kommen ohne
 * Restricted Data Token, sobald die App die Rolle dafür hat.
 */

export interface AmazonUrls {
  /** SP-API Europa */
  api: string;
  /** Login with Amazon: Tokens */
  token: string;
  /** Seller Central Deutschland: Zustimmungsseite */
  consent: string;
}

export const AMAZON_URLS: AmazonUrls = {
  api: "https://sellingpartnerapi-eu.amazon.com",
  token: "https://api.amazon.com",
  consent: "https://sellercentral.amazon.de",
};

/** Amazon.de */
export const AMAZON_MARKETPLACE = "A1PA6795UKMFR9";
export const AMAZON_CURRENCY = "EUR";

export interface AmazonConfig {
  /** Application ID (amzn1.sellerapps.app.…) für die Zustimmungsseite */
  appId: string;
  /** LWA-Zugang der App */
  clientId: string;
  clientSecret: string;
  /** Rücksprung-Adresse, wie bei der App hinterlegt */
  redirectUri: string;
  /** App im Entwurf (noch nicht freigegeben): version=beta bei der Freigabe */
  draft: boolean;
  urls: AmazonUrls;
  /** Für Tests ein Nachbau */
  fetch?: typeof fetch;
}

const TIMEOUT_MS = 20_000;
const USER_AGENT = "wawisys/1.0 (Language=TypeScript)";

/** Fehler bei Amazon – Text ist für den Händler gedacht */
export class AmazonError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly codes: string[] = [],
  ) {
    super(message);
  }
}
/** Freigabe abgelaufen oder widerrufen: neu verbinden */
export class AmazonAuthError extends AmazonError {}

/* ---------- Freigabe (Website-Ablauf) ---------- */

/**
 * Schritt 1: Zustimmungsseite in Seller Central. Danach ruft Amazon die Anmelde-Adresse von
 * wawisys auf (amazon_callback_uri, amazon_state), wawisys schickt zurück (Schritt 2), und am
 * Ende kommt der Händler mit spapi_oauth_code an der Rücksprung-Adresse an.
 */
export function amazonConsentUrl(config: AmazonConfig, state: string): string {
  const url = new URL("/apps/authorize/consent", config.urls.consent);
  url.search = new URLSearchParams({
    application_id: config.appId,
    state,
    ...(config.draft ? { version: "beta" } : {}),
  }).toString();
  return url.toString();
}

const AMAZON_HOST =
  /(^|\.)amazon\.(com|de|co\.uk|fr|it|es|nl|pl|se|com\.be|com\.tr|ie|eg|sa|ae|in)$/;

/**
 * Schritt 2: zurück zu Amazon mit amazon_state, eigenem state und der Rücksprung-Adresse.
 * amazon_callback_uri ist eine Eingabe – nur https-Adressen von Amazon (sonst null).
 */
export function amazonLoginRedirect(
  config: AmazonConfig,
  input: { callbackUri: string; amazonState: string; state: string },
): string | null {
  let url: URL;
  try {
    url = new URL(input.callbackUri);
  } catch {
    return null;
  }
  const test = new URL(config.urls.consent);
  const trusted =
    (url.protocol === "https:" && AMAZON_HOST.test(url.hostname)) ||
    (url.origin === test.origin && !AMAZON_HOST.test(test.hostname));
  if (!trusted || !input.amazonState || input.amazonState.length > 2000) return null;
  url.searchParams.set("amazon_state", input.amazonState);
  url.searchParams.set("state", input.state);
  url.searchParams.set("redirect_uri", config.redirectUri);
  if (config.draft) url.searchParams.set("version", "beta");
  return url.toString();
}

export interface AmazonTokens {
  accessToken: string;
  /** Sekunden */
  expiresIn: number;
  refreshToken?: string;
}

async function tokenRequest(
  config: AmazonConfig,
  body: Record<string, string>,
): Promise<AmazonTokens> {
  const response = await (config.fetch ?? fetch)(new URL("/auth/o2/token", config.urls.token), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: new URLSearchParams({
      ...body,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    const text = data.error_description || data.error || `HTTP ${response.status}`;
    if (data.error === "invalid_grant" || response.status === 401)
      throw new AmazonAuthError(`Amazon hat den Zugang abgelehnt (${text}). Bitte neu verbinden.`);
    throw new AmazonError(`Amazon-Anmeldung fehlgeschlagen: ${text}`, response.status);
  }
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? 3600,
    ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
  };
}

/** Code von der Rücksprung-Adresse (5 Minuten gültig) gegen Tokens tauschen */
export function amazonExchangeCode(config: AmazonConfig, code: string): Promise<AmazonTokens> {
  return tokenRequest(config, {
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });
}

/** Zugangs-Token (1 Stunde) aus dem Erneuerungs-Token */
export function amazonRefresh(config: AmazonConfig, refreshToken: string): Promise<AmazonTokens> {
  return tokenRequest(config, { grant_type: "refresh_token", refresh_token: refreshToken });
}

/* ---------- Aufrufe ---------- */

interface AmazonErrorBody {
  errors?: { code?: string; message?: string; details?: string }[];
}

/** Fehlertext aus der Antwort von Amazon */
export function amazonErrorText(body: unknown, status: number): string {
  const errors = (body as AmazonErrorBody | null)?.errors ?? [];
  const texts = [...new Set(errors.map((e) => e.message).filter(Boolean))];
  return texts.length > 0 ? texts.join(" ") : `HTTP ${status}`;
}

export interface AmazonCall {
  config: AmazonConfig;
  token: string;
}

function amzDate(date = new Date()): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

async function call<T>(
  { config, token }: AmazonCall,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  query: Record<string, string | undefined> = {},
  body?: unknown,
): Promise<{ status: number; data: T | null }> {
  const url = new URL(path, config.urls.api);
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) url.searchParams.set(key, value);
  const response = await (config.fetch ?? fetch)(url, {
    method,
    headers: {
      "x-amz-access-token": token,
      "x-amz-date": amzDate(),
      "user-agent": USER_AGENT,
      accept: "application/json",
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
  if (!response.ok) {
    const message = amazonErrorText(data, response.status);
    const codes = ((data as AmazonErrorBody | null)?.errors ?? [])
      .map((e) => e.code)
      .filter((c): c is string => typeof c === "string");
    if (response.status === 401 || (response.status === 403 && /expired|revoked/i.test(message)))
      throw new AmazonAuthError(
        "Die Amazon-Freigabe ist abgelaufen. Bitte neu verbinden.",
        response.status,
      );
    if (response.status === 403)
      throw new AmazonError(
        `Amazon verweigert den Zugriff (${message}). Fehlt der App eine Rolle?`,
        403,
        codes,
      );
    if (response.status === 429)
      throw new AmazonError(
        "Amazon begrenzt gerade die Abfragen – der nächste Abgleich versucht es erneut.",
        429,
        codes,
      );
    throw new AmazonError(`Amazon: ${message}`, response.status, codes);
  }
  return { status: response.status, data: data as T | null };
}

/* ---------- Verkäuferkonto ---------- */

/** Verkauft das Konto auf Amazon.de? Name des Shops für die Anzeige (Sellers API) */
export async function amazonSeller(c: AmazonCall): Promise<{ storeName: string }> {
  const { data } = await call<{
    payload?: {
      marketplace?: { id?: string };
      participation?: { isParticipating?: boolean };
      storeName?: string;
    }[];
  }>(c, "GET", "/sellers/v1/marketplaceParticipations");
  const de = (data?.payload ?? []).find((p) => p.marketplace?.id === AMAZON_MARKETPLACE);
  if (!de?.participation?.isParticipating)
    throw new AmazonError("Dieses Amazon-Konto verkauft nicht auf Amazon.de.");
  return { storeName: de.storeName ?? "" };
}

/* ---------- Katalog ---------- */

export interface AmazonProduct {
  asin: string;
  title: string;
  brand: string;
  imageUrl: string | null;
}

interface CatalogItem {
  asin?: string;
  summaries?: { marketplaceId?: string; itemName?: string; brand?: string }[];
  images?: {
    marketplaceId?: string;
    images?: { variant?: string; link?: string; width?: number }[];
  }[];
}

function productOf(item: CatalogItem): AmazonProduct | null {
  if (!item.asin) return null;
  const summary =
    item.summaries?.find((s) => s.marketplaceId === AMAZON_MARKETPLACE) ?? item.summaries?.[0];
  const images =
    item.images?.find((i) => i.marketplaceId === AMAZON_MARKETPLACE)?.images ??
    item.images?.[0]?.images ??
    [];
  const main = images.find((i) => i.variant === "MAIN" && (i.width ?? 0) <= 500) ?? images[0];
  return {
    asin: item.asin,
    title: summary?.itemName ?? "",
    brand: summary?.brand ?? "",
    imageUrl: main?.link ?? null,
  };
}

/** Produkte bei Amazon.de zu einer EAN (meist eins) */
export async function amazonProductsByEan(c: AmazonCall, ean: string): Promise<AmazonProduct[]> {
  const { data } = await call<{ items?: CatalogItem[] }>(c, "GET", "/catalog/2022-04-01/items", {
    identifiers: ean,
    identifiersType: "EAN",
    marketplaceIds: AMAZON_MARKETPLACE,
    includedData: "summaries,images",
    locale: "de_DE",
  });
  return (data?.items ?? []).map(productOf).filter((p): p is AmazonProduct => p !== null);
}

/** Ein Produkt per ASIN; unbekannt → null */
export async function amazonProduct(c: AmazonCall, asin: string): Promise<AmazonProduct | null> {
  try {
    const { data } = await call<CatalogItem>(
      c,
      "GET",
      `/catalog/2022-04-01/items/${encodeURIComponent(asin)}`,
      { marketplaceIds: AMAZON_MARKETPLACE, includedData: "summaries,images", locale: "de_DE" },
    );
    return data ? productOf(data) : null;
  } catch (error) {
    if (error instanceof AmazonError && error.status === 404) return null;
    throw error;
  }
}

/** ASIN: 10 Zeichen, Großbuchstaben und Ziffern */
export function isAsin(value: string): boolean {
  return /^[A-Z0-9]{10}$/.test(value);
}

/* ---------- Angebote (Listings Items 2021-08-01) ---------- */

export interface AmazonOfferInput {
  asin: string;
  /** Cent brutto */
  price: number;
  quantity: number;
}

const marketplace = { marketplace_id: AMAZON_MARKETPLACE };

function offerAttribute(price: number) {
  return {
    currency: AMAZON_CURRENCY,
    audience: "ALL",
    ...marketplace,
    our_price: [{ schedule: [{ value_with_tax: Number((price / 100).toFixed(2)) }] }],
  };
}

function availabilityAttribute(quantity: number) {
  return { fulfillment_channel_code: "DEFAULT", quantity: Math.max(0, quantity) };
}

/**
 * Angebot auf ein vorhandenes Produkt (LISTING_OFFER_ONLY, Produkttyp PRODUCT): Zustand neu,
 * Preis mit Steuer, Bestand vom Händler versendet. Texte und Bilder kommen von Amazon.
 */
export function amazonOfferBody(input: AmazonOfferInput): Record<string, unknown> {
  return {
    productType: "PRODUCT",
    requirements: "LISTING_OFFER_ONLY",
    attributes: {
      condition_type: [{ value: "new_new", ...marketplace }],
      merchant_suggested_asin: [{ value: input.asin, ...marketplace }],
      purchasable_offer: [offerAttribute(input.price)],
      fulfillment_availability: [availabilityAttribute(input.quantity)],
    },
  };
}

/** Nur Preis und Bestand ändern (merge lässt alles andere stehen) */
export function amazonPriceQuantityPatch(input: {
  price: number;
  quantity: number;
}): Record<string, unknown> {
  return {
    productType: "PRODUCT",
    patches: [
      {
        op: "merge",
        path: "/attributes/fulfillment_availability",
        value: [availabilityAttribute(input.quantity)],
      },
      {
        op: "merge",
        path: "/attributes/purchasable_offer",
        value: [offerAttribute(input.price)],
      },
    ],
  };
}

export interface AmazonSubmission {
  status?: "ACCEPTED" | "INVALID" | "VALID";
  issues?: { code?: string; message?: string; severity?: string }[];
}

/** Fehler einer Übertragung für den Händler; null = angenommen */
export function amazonSubmissionError(submission: AmazonSubmission | null): string | null {
  const errors = (submission?.issues ?? []).filter((i) => i.severity === "ERROR");
  if (submission?.status === "ACCEPTED" && errors.length === 0) return null;
  const texts = [...new Set(errors.map((e) => e.message).filter(Boolean))];
  return texts.length > 0
    ? `Amazon: ${texts.join(" ")}`
    : "Amazon hat das Angebot nicht angenommen.";
}

const listingPath = (sellerId: string, sku: string) =>
  `/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`;
const listingQuery = { marketplaceIds: AMAZON_MARKETPLACE, issueLocale: "de_DE" };

export async function amazonPutListing(
  c: AmazonCall,
  sellerId: string,
  sku: string,
  body: Record<string, unknown>,
): Promise<AmazonSubmission | null> {
  return (await call<AmazonSubmission>(c, "PUT", listingPath(sellerId, sku), listingQuery, body))
    .data;
}

export async function amazonPatchListing(
  c: AmazonCall,
  sellerId: string,
  sku: string,
  body: Record<string, unknown>,
): Promise<AmazonSubmission | null> {
  return (await call<AmazonSubmission>(c, "PATCH", listingPath(sellerId, sku), listingQuery, body))
    .data;
}

/** Angebot löschen; schon weg (404) zählt als erledigt */
export async function amazonDeleteListing(
  c: AmazonCall,
  sellerId: string,
  sku: string,
): Promise<void> {
  try {
    await call(c, "DELETE", listingPath(sellerId, sku), listingQuery);
  } catch (error) {
    if (error instanceof AmazonError && error.status === 404) return;
    throw error;
  }
}

/* ---------- Bestellungen (Orders 2026-01-01) ---------- */

export interface AmazonMoney {
  amount?: string;
  currencyCode?: string;
}

interface AmazonBreakdown {
  type?: string;
  subtotal?: AmazonMoney;
  detailedBreakdowns?: { subtype?: string; value?: AmazonMoney }[];
}

export interface AmazonOrderItem {
  orderItemId: string;
  quantityOrdered?: number;
  product?: {
    asin?: string;
    title?: string;
    sellerSku?: string;
    price?: { unitPrice?: AmazonMoney };
  };
  proceeds?: { proceedsTotal?: AmazonMoney; breakdowns?: AmazonBreakdown[] };
}

export interface AmazonAddress {
  name?: string;
  companyName?: string;
  addressLine1?: string;
  addressLine2?: string;
  addressLine3?: string;
  city?: string;
  postalCode?: string;
  countryCode?: string;
  phone?: string;
}

export interface AmazonOrder {
  orderId: string;
  createdTime?: string;
  lastUpdatedTime?: string;
  salesChannel?: { marketplaceId?: string };
  buyer?: {
    buyerName?: string;
    buyerEmail?: string;
    buyerCompanyName?: string;
    buyerPurchaseOrderNumber?: string;
  };
  recipient?: { deliveryAddress?: AmazonAddress };
  fulfillment?: { fulfillmentStatus?: string; fulfilledBy?: string };
  orderItems?: AmazonOrderItem[];
}

const MAX_PAGES = 20;

/**
 * Bestellungen von Amazon.de, geändert seit `since`, nur vom Händler versendete. Amazon nennt in
 * der Antwort, bis wann die Liste vollständig ist – von dort geht der nächste Abgleich weiter.
 */
export async function amazonOrdersSince(
  c: AmazonCall,
  since: Date,
): Promise<{ orders: AmazonOrder[]; until: Date }> {
  const orders: AmazonOrder[] = [];
  let paginationToken: string | undefined;
  let until: Date | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await call<{
      orders?: AmazonOrder[];
      pagination?: { nextToken?: string };
      lastUpdatedBefore?: string;
    }>(c, "GET", "/orders/2026-01-01/orders", {
      lastUpdatedAfter: since.toISOString(),
      marketplaceIds: AMAZON_MARKETPLACE,
      fulfilledBy: "MERCHANT",
      includedData: "BUYER,RECIPIENT,PROCEEDS,FULFILLMENT",
      maxResultsPerPage: "100",
      paginationToken,
    });
    orders.push(...(data?.orders ?? []));
    if (!until && data?.lastUpdatedBefore) until = new Date(data.lastUpdatedBefore);
    paginationToken = data?.pagination?.nextToken;
    if (!paginationToken) break;
  }
  const fallback = new Date(Date.now() - 2 * 60 * 1000);
  return {
    orders,
    until: until && !Number.isNaN(until.getTime()) && until < fallback ? until : fallback,
  };
}

/** Eine Bestellung mit Positionen (für die Versandbestätigung) */
export async function amazonOrder(c: AmazonCall, orderId: string): Promise<AmazonOrder> {
  const { data } = await call<{ order?: AmazonOrder }>(
    c,
    "GET",
    `/orders/2026-01-01/orders/${encodeURIComponent(orderId)}`,
  );
  if (!data?.order) throw new AmazonError(`Bestellung ${orderId} nicht gefunden.`, 404);
  return data.order;
}

export interface AmazonShipment {
  items: { orderItemId: string; quantity: number }[];
  /** Je Paket einer Bestellung eindeutig (Teilsendungen: ihre Nummer) */
  packageReferenceId?: string;
  carrierCode: string;
  carrierName: string | null;
  trackingNumber: string;
  shippedAt: Date;
}

/** Versand melden (Orders v0 confirmShipment – in 2026-01-01 gibt es dafür keinen Ersatz) */
export async function amazonConfirmShipment(
  c: AmazonCall,
  orderId: string,
  shipment: AmazonShipment,
): Promise<void> {
  await call(
    c,
    "POST",
    `/orders/v0/orders/${encodeURIComponent(orderId)}/shipmentConfirmation`,
    {},
    {
      marketplaceId: AMAZON_MARKETPLACE,
      packageDetail: {
        packageReferenceId: shipment.packageReferenceId ?? "1",
        carrierCode: shipment.carrierCode,
        ...(shipment.carrierName ? { carrierName: shipment.carrierName } : {}),
        trackingNumber: shipment.trackingNumber,
        shipDate: shipment.shippedAt.toISOString(),
        orderItems: shipment.items,
      },
    },
  );
}

/* ---------- Beträge, Versanddienste ---------- */

/** „12.34“ EUR → 1234 Cent; andere Währungen kennt wawisys nicht */
export function centsFromAmazon(money: AmazonMoney | undefined): number {
  if (!money?.amount) return 0;
  if (money.currencyCode && money.currencyCode !== AMAZON_CURRENCY)
    throw new AmazonError(`Bestellung in ${money.currencyCode} – wawisys rechnet nur in Euro.`);
  const cents = Math.round(Number(money.amount) * 100);
  if (!Number.isFinite(cents)) throw new AmazonError(`Unlesbarer Betrag „${money.amount}“.`);
  return cents;
}

/**
 * Versanddienst in wawisys → Code bei Amazon. Bekannte Dienste mit ihrem Namen in Amazons
 * Liste, sonst „Other“ mit Namen (das verlangt Amazon dann).
 */
const CARRIER_CODES: Record<string, string> = {
  dhl: "DHL",
  dpd: "DPD",
  gls: "GLS",
  ups: "UPS",
  hermes: "Hermes",
  post: "Deutsche Post",
};

export function amazonCarrier(carrier: string | null): { code: string; name: string | null } {
  const code = carrier ? CARRIER_CODES[carrier] : undefined;
  return code ? { code, name: null } : { code: "Other", name: "Anderer Versanddienst" };
}

/* ---------- Bestellung → wawisys ---------- */

export type AmazonOrderState = "import" | "wait" | "cancelled";

/**
 * Was der Abgleich mit einer Bestellung macht. Amazon gibt Bestellungen erst als UNSHIPPED frei,
 * wenn die Zahlung durch ist; PENDING ist noch nicht bezahlt. Von Amazon versendete (FBA)
 * kommen gar nicht erst (Filter MERCHANT), stehen aber zur Sicherheit auf „wait“.
 */
export function amazonOrderState(order: AmazonOrder): AmazonOrderState {
  if (order.fulfillment?.fulfilledBy === "AMAZON") return "wait";
  if (order.salesChannel?.marketplaceId && order.salesChannel.marketplaceId !== AMAZON_MARKETPLACE)
    return "wait";
  switch (order.fulfillment?.fulfillmentStatus) {
    case "CANCELLED":
      return "cancelled";
    case "UNSHIPPED":
    case "PARTIALLY_SHIPPED":
    case "SHIPPED":
      return "import";
    default:
      return "wait";
  }
}

function breakdownSum(item: AmazonOrderItem, type: string): number {
  return (item.proceeds?.breakdowns ?? [])
    .filter((b) => b.type === type)
    .reduce((sum, b) => sum + Math.abs(centsFromAmazon(b.subtotal)), 0);
}

function detailSum(item: AmazonOrderItem, type: string, subtype: string): number {
  return (item.proceeds?.breakdowns ?? [])
    .filter((b) => b.type === type)
    .flatMap((b) => b.detailedBreakdowns ?? [])
    .filter((d) => d.subtype === subtype)
    .reduce((sum, d) => sum + Math.abs(centsFromAmazon(d.value)), 0);
}

/**
 * Eine Position in Cent brutto: Ware (nach Rabatt) und Versandanteil. Ob Amazon die Steuer in
 * ITEM schon enthält (Preise in der EU sind Bruttopreise) oder getrennt in TAX führt, zeigt die
 * Summe: Geht proceedsTotal nur mit TAX auf, wird der Steueranteil dazugerechnet.
 */
export function amazonItemAmounts(item: AmazonOrderItem): { goods: number; shipping: number } {
  const quantity = Math.max(1, item.quantityOrdered ?? 1);
  if (!item.proceeds?.proceedsTotal?.amount) {
    return { goods: centsFromAmazon(item.product?.price?.unitPrice) * quantity, shipping: 0 };
  }
  const total = centsFromAmazon(item.proceeds.proceedsTotal);
  const discount = breakdownSum(item, "DISCOUNT");
  const tax = breakdownSum(item, "TAX");
  const withoutTax =
    breakdownSum(item, "ITEM") +
    breakdownSum(item, "SHIPPING") +
    breakdownSum(item, "GIFT_WRAP") +
    breakdownSum(item, "COD_FEE") +
    breakdownSum(item, "OTHER") -
    discount;
  const taxSeparate = tax > 0 && Math.abs(total - (withoutTax + tax)) <= 1;
  const shipping = Math.max(
    0,
    breakdownSum(item, "SHIPPING") -
      detailSum(item, "DISCOUNT", "SHIPPING") +
      (taxSeparate ? detailSum(item, "TAX", "SHIPPING") : 0),
  );
  return { goods: Math.max(0, total - shipping), shipping };
}

function addressOf(a: AmazonAddress | undefined, fallbackName: string): Address {
  const street2 = [a?.addressLine2, a?.addressLine3].filter(Boolean).join(", ");
  return {
    name: a?.name?.trim() || fallbackName,
    ...(a?.companyName ? { company: a.companyName } : {}),
    street: a?.addressLine1 ?? "",
    ...(street2 ? { street2 } : {}),
    postalCode: a?.postalCode ?? "",
    city: a?.city ?? "",
    country: a?.countryCode ?? "DE",
  };
}

/**
 * Amazon-Bestellung in das Format für importMarketplaceOrder. Amazon nennt keine
 * Rechnungsadresse – sie ist die Lieferadresse. Die E-Mail ist Amazons Weiterleitungsadresse.
 */
export function normalizeAmazonOrder(order: AmazonOrder): MarketplaceOrder {
  const buyerName = order.buyer?.buyerName?.trim() ?? "";
  const shippingAddress = addressOf(order.recipient?.deliveryAddress, buyerName || "Amazon-Käufer");
  const billingAddress =
    order.buyer?.buyerCompanyName && !shippingAddress.company
      ? { ...shippingAddress, company: order.buyer.buyerCompanyName }
      : shippingAddress;
  let shippingCost = 0;
  const lines: MarketplaceOrderLine[] = (order.orderItems ?? []).map((item) => {
    const amounts = amazonItemAmounts(item);
    shippingCost += amounts.shipping;
    return {
      lineItemId: item.orderItemId,
      sku: item.product?.sellerSku ?? "",
      title: item.product?.title ?? "",
      quantity: Math.max(1, item.quantityOrdered ?? 1),
      lineTotal: amounts.goods,
    };
  });
  const po = order.buyer?.buyerPurchaseOrderNumber;
  return {
    orderId: order.orderId,
    createdAt: new Date(order.createdTime ?? Date.now()),
    buyer: "",
    email: (order.buyer?.buyerEmail ?? "").toLowerCase(),
    phone: order.recipient?.deliveryAddress?.phone ?? null,
    billingAddress,
    shippingAddress,
    note: po ? `Bestellnummer des Käufers: ${po}` : "",
    lines,
    shippingCost,
  };
}
