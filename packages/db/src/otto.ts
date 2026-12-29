import type { MarketplaceOrder, MarketplaceOrderLine } from "./ebay.js";
import type { Address } from "./schema/customers.js";
import type { ProductSafetyContact } from "./schema/marketplace.js";

/*
 * OTTO-Anbindung (Phase N, Sprints N8–N10, docs/MARKTPLAETZE.md). Ohne SDK, nur die Aufrufe, die
 * wawisys braucht. Quellen: OTTO Market API (api.otto.market/docs, OpenAPI unter
 * api.otto.market/docs/openapi.json: Products V5, Availability V1, Orders V4, Shipments V1,
 * ShippingProfiles V1) und die Anleitung für Service-Partner (api.otto.market/docs/sp-integration:
 * App-Installation, Anmeldung, Installations-Token).
 *
 * Eine wawisys-Installation hat eine OTTO-App (Env), jede Firma installiert sie in OTTO Partner
 * Connect. Ein Erneuerungs-Token gibt es nicht: wawisys merkt sich die Installations-ID und holt
 * damit bei Bedarf ein Token für 30 Minuten (Entwickler-Token → Installations-Token).
 */

export interface OttoUrls {
  /** API und Anmeldung liegen auf demselben Host */
  api: string;
}

export const OTTO_URLS = {
  production: { api: "https://api.otto.market" },
  sandbox: { api: "https://sandbox.api.otto.market" },
} satisfies Record<string, OttoUrls>;

/** Bereiche, für die wawisys ein Installations-Token holt */
export const OTTO_SCOPES = ["products", "availability", "orders", "shipments", "shipping-profiles"];
export const OTTO_CURRENCY = "EUR";

export interface OttoConfig {
  /** App-ID aus OTTO Partner Connect */
  appId: string;
  clientId: string;
  clientSecret: string;
  /** Rücksprung-Adresse (Authorization Callback URL), wie bei der App hinterlegt */
  redirectUri: string;
  /** Installationslink der App (steht in den App-Details) */
  installUrl: string;
  urls: OttoUrls;
  /** Für Tests ein Nachbau */
  fetch?: typeof fetch;
}

const TIMEOUT_MS = 20_000;
const USER_AGENT = "wawisys/1.0";

/** Fehler bei OTTO – Text ist für den Händler gedacht */
export class OttoError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}
/** App deinstalliert oder Zugang abgelaufen: neu verbinden */
export class OttoAuthError extends OttoError {}

/* ---------- Installation und Anmeldung ---------- */

/** Schritt 1: Installationslink mit state – OTTO schickt danach zur Anmelde-Adresse von wawisys */
export function ottoInstallUrl(config: OttoConfig, state: string): string {
  const url = new URL(config.installUrl);
  url.searchParams.set("state", state);
  return url.toString();
}

/** Schritt 2: Anmeldung bei OTTO (Authorization Code) – auch, wenn die App schon installiert ist */
export function ottoAuthorizeUrl(config: OttoConfig, state: string): string {
  const url = new URL("/oauth2/auth", config.urls.api);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: "installation partnerId",
    state,
  }).toString();
  return url.toString();
}

async function tokenRequest(
  config: OttoConfig,
  body: Record<string, string>,
): Promise<{ accessToken: string; expiresIn: number }> {
  const response = await (config.fetch ?? fetch)(new URL("/oauth2/token", config.urls.api), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": USER_AGENT },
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
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    const text = data.error_description || data.error || `HTTP ${response.status}`;
    if (data.error === "invalid_grant" || data.error === "invalid_client")
      throw new OttoAuthError(`OTTO hat die Anmeldung abgelehnt (${text}).`, response.status);
    throw new OttoError(`OTTO-Anmeldung fehlgeschlagen: ${text}`, response.status);
  }
  return { accessToken: data.access_token, expiresIn: data.expires_in ?? 1800 };
}

/** Code von der Rücksprung-Adresse gegen ein Token des Händlers tauschen */
export function ottoExchangeCode(
  config: OttoConfig,
  code: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  return tokenRequest(config, {
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });
}

/** Partner-ID aus dem Token des Händlers (nur zur Anzeige, nicht geprüft) */
export function ottoPartnerIdFromToken(token: string): string {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    const id = payload.partnerId ?? payload.partner_id ?? payload.sub;
    return typeof id === "string" || typeof id === "number" ? String(id) : "";
  } catch {
    return "";
  }
}

/** Installation der App beim Händler (mit dessen Token) */
export async function ottoInstallation(config: OttoConfig, userToken: string): Promise<string> {
  const { data } = await call<{ installationId?: string }>(
    { config, token: userToken },
    "GET",
    `/v1/apps/${encodeURIComponent(config.appId)}/installation`,
  );
  if (!data?.installationId)
    throw new OttoError(
      "OTTO kennt keine Installation der App für dieses Konto. Bitte die App zuerst in OTTO Partner Connect installieren.",
    );
  return data.installationId;
}

/** Entwickler-Token der App (Client Credentials) */
export function ottoDeveloperToken(
  config: OttoConfig,
): Promise<{ accessToken: string; expiresIn: number }> {
  return tokenRequest(config, { grant_type: "client_credentials", scope: "developer" });
}

/** Token für eine Installation (30 Minuten) */
export async function ottoInstallationToken(
  config: OttoConfig,
  developerToken: string,
  installationId: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  const response = await (config.fetch ?? fetch)(
    new URL(
      `/v1/apps/${encodeURIComponent(config.appId)}/installations/${encodeURIComponent(installationId)}/accessToken`,
      config.urls.api,
    ),
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${developerToken}`,
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": USER_AGENT,
      },
      body: new URLSearchParams({ scope: OTTO_SCOPES.join(" ") }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
  };
  if (response.status === 401 || response.status === 403 || response.status === 404)
    throw new OttoAuthError(
      "OTTO kennt die Installation nicht mehr (App deinstalliert?). Bitte neu verbinden.",
      response.status,
    );
  if (!response.ok || !data.access_token)
    throw new OttoError(`OTTO-Anmeldung fehlgeschlagen: HTTP ${response.status}`, response.status);
  return { accessToken: data.access_token, expiresIn: data.expires_in ?? 1800 };
}

/* ---------- Aufrufe ---------- */

interface OttoErrorItem {
  title?: string;
  detail?: string;
  jsonPath?: string;
}

/** Fehlertext aus der Antwort von OTTO (errors als Liste oder als einzelnes Objekt) */
export function ottoErrorText(body: unknown, status: number): string {
  const raw = (body as { errors?: OttoErrorItem[] | OttoErrorItem } | null)?.errors;
  const errors = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const texts = [
    ...new Set(
      errors
        .map((e) => [e.detail || e.title, e.jsonPath ? `(${e.jsonPath})` : ""].join(" ").trim())
        .filter(Boolean),
    ),
  ];
  return texts.length > 0 ? texts.join(" ") : `HTTP ${status}`;
}

export interface OttoCall {
  config: OttoConfig;
  token: string;
}

async function call<T>(
  { config, token }: OttoCall,
  method: "GET" | "POST",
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
      authorization: `Bearer ${token}`,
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
    const message = ottoErrorText(data, response.status);
    if (response.status === 401)
      throw new OttoAuthError("Der OTTO-Zugang ist abgelaufen. Bitte neu verbinden.", 401);
    if (response.status === 403)
      throw new OttoError(
        `OTTO verweigert den Zugriff (${message}). Fehlt der App ein Bereich (Scope)?`,
        403,
      );
    if (response.status === 429)
      throw new OttoError(
        "OTTO begrenzt gerade die Abfragen – der nächste Abgleich versucht es erneut.",
        429,
      );
    throw new OttoError(`OTTO: ${message}`, response.status);
  }
  return { status: response.status, data: data as T | null };
}

/** Pfad und Abfrage eines Links von OTTO (relativ oder absolut) */
function linkTarget(href: string, base: string): { path: string; query: Record<string, string> } {
  const url = new URL(href, base);
  return { path: url.pathname, query: Object.fromEntries(url.searchParams) };
}

function nextLink(links: { rel?: string; href?: string }[] | undefined): string | null {
  return links?.find((l) => l.rel === "next")?.href ?? null;
}

/* ---------- Versandprofile ---------- */

export interface OttoShippingProfile {
  id: string;
  name: string;
  deliveryType: string;
}

export async function ottoShippingProfiles(c: OttoCall): Promise<OttoShippingProfile[]> {
  const { data } = await call<{
    results?: { shippingProfileId: string; shippingProfileName: string; deliveryType: string }[];
  }>(c, "GET", "/v1/shipping-profiles");
  return (data?.results ?? []).map((p) => ({
    id: p.shippingProfileId,
    name: p.shippingProfileName,
    deliveryType: p.deliveryType,
  }));
}

/* ---------- Kategorien und Marken ---------- */

export interface OttoCategoryName {
  category: string;
  group: string;
}

const PAGE_LIMIT = 50;

/** Alle Kategorien mit ihrer Gruppe (ohne Merkmale) – zum Suchen */
export async function ottoCategoryNames(c: OttoCall): Promise<OttoCategoryName[]> {
  const names: OttoCategoryName[] = [];
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const { data } = await call<{
      categoryGroups?: { categoryGroup?: string; categories?: string[] }[];
      links?: { rel?: string; href?: string }[];
    }>(c, "GET", "/v5/products/categories", { page: String(page), limit: "2000" });
    for (const group of data?.categoryGroups ?? [])
      for (const category of group.categories ?? [])
        names.push({ category, group: group.categoryGroup ?? "" });
    if (!nextLink(data?.links) || (data?.categoryGroups ?? []).length === 0) break;
  }
  return names;
}

export interface OttoAttribute {
  name: string;
  /** z. B. HIGH; OTTO nennt die Werte nicht abschließend */
  relevance: string;
  multiValue: boolean;
  allowedValues: string[];
  recommendedValues: string[];
  unit: string;
  description: string;
}

export interface OttoCategory {
  category: string;
  group: string;
  attributes: OttoAttribute[];
  /** Merkmale, über die sich Varianten unterscheiden dürfen */
  variationThemes: string[];
  /** Lebensmittel bzw. Futter: Angaben zum Lebensmittelunternehmer statt Produktsicherheit */
  food: boolean;
}

/** Eine Kategorie mit Merkmalen; null, wenn OTTO sie nicht kennt */
export async function ottoCategory(c: OttoCall, category: string): Promise<OttoCategory | null> {
  const { data } = await call<{
    categoryGroups?: {
      categoryGroup?: string;
      categories?: string[];
      variationThemes?: string[];
      attributes?: {
        name?: string;
        relevance?: string;
        multiValue?: boolean;
        allowedValues?: string[];
        recommendedValues?: string[];
        unit?: string;
        description?: string;
      }[];
      additionalRequirements?: { jsonPath?: string; name?: string }[];
    }[];
  }>(c, "GET", "/v5/products/categories", { category });
  const group = (data?.categoryGroups ?? []).find((g) => g.categories?.includes(category));
  if (!group) return null;
  return {
    category,
    group: group.categoryGroup ?? "",
    variationThemes: group.variationThemes ?? [],
    attributes: (group.attributes ?? [])
      .filter((a): a is typeof a & { name: string } => typeof a.name === "string" && !!a.name)
      .map((a) => ({
        name: a.name,
        relevance: a.relevance ?? "",
        multiValue: a.multiValue ?? false,
        allowedValues: a.allowedValues ?? [],
        recommendedValues: a.recommendedValues ?? [],
        unit: a.unit ?? "",
        description: a.description ?? "",
      })),
    food: (group.additionalRequirements ?? []).some((r) =>
      /food|feed/i.test(`${r.jsonPath ?? ""} ${r.name ?? ""}`),
    ),
  };
}

/** Wichtige Merkmale zuerst anzeigen (OTTO: relevance HIGH bzw. MANDATORY) */
export function ottoAttributeImportant(attribute: OttoAttribute): boolean {
  return /HIGH|MANDATORY/i.test(attribute.relevance);
}

export interface OttoBrand {
  id: string;
  name: string;
}

/** Alle nutzbaren Marken bei OTTO */
export async function ottoBrands(c: OttoCall): Promise<OttoBrand[]> {
  const brands: OttoBrand[] = [];
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const { data } = await call<{
      brands?: { id?: string; name?: string; usable?: boolean }[];
      links?: { rel?: string; href?: string }[];
    }>(c, "GET", "/v5/products/brands", { page: String(page), limit: "5000" });
    for (const b of data?.brands ?? [])
      if (b.id && b.name && b.usable !== false) brands.push({ id: b.id, name: b.name });
    if (!nextLink(data?.links) || (data?.brands ?? []).length === 0) break;
  }
  return brands;
}

/** Suche in einer Liste: erst Treffer am Anfang, dann irgendwo im Namen */
export function ottoSearch<T>(items: T[], name: (item: T) => string, q: string, limit = 30): T[] {
  const needle = q.trim().toLocaleLowerCase("de");
  if (!needle) return [];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const n = name(item).toLocaleLowerCase("de");
    if (n.startsWith(needle)) starts.push(item);
    else if (n.includes(needle)) contains.push(item);
  }
  return [...starts, ...contains].slice(0, limit);
}

/* ---------- Produkte ---------- */

export type OttoVat = "FULL" | "REDUCED" | "FREE";

/** Steuersatz in wawisys → OTTO */
export function ottoVat(taxRate: number): OttoVat {
  if (taxRate >= 19) return "FULL";
  if (taxRate > 0) return "REDUCED";
  return "FREE";
}

export interface OttoProductInput {
  /** Gruppiert die Varianten eines Artikels bei OTTO (höchstens 50 Zeichen) */
  productReference: string;
  sku: string;
  ean: string | null;
  title: string;
  description: string;
  category: string;
  brandId: string;
  /** Merkmale des Artikels und der Variante */
  attributes: Record<string, string[]>;
  imageUrls: string[];
  /** Cent brutto */
  price: number;
  taxRate: number;
  /** Händler (verpflichtend) und Hersteller; bei Lebensmitteln der Lebensmittelunternehmer */
  distributor: ProductSafetyContact | null;
  manufacturer: ProductSafetyContact | null;
  food: boolean;
  shopUrl: string | null;
}

/** Was vor dem Übertragen fehlt – in Worten für den Händler */
export function ottoProductProblems(input: OttoProductInput): string[] {
  const problems: string[] = [];
  if (!input.ean) problems.push("OTTO verlangt eine EAN je Variante.");
  else if (!/^\d{8,14}$/.test(input.ean)) problems.push("Die EAN hat nicht 8 bis 14 Ziffern.");
  else if (input.ean.startsWith("2"))
    problems.push("EANs, die mit 2 beginnen (Hausnummern), nimmt OTTO nicht an.");
  if (!input.category) problems.push("Bitte eine OTTO-Kategorie wählen.");
  if (!input.brandId) problems.push("Bitte die Marke aus OTTOs Markenliste wählen.");
  if (input.imageUrls.length === 0) problems.push("OTTO braucht mindestens ein Bild.");
  if (!input.distributor?.name || !input.distributor.address)
    problems.push(
      "Für die Produktsicherheit fehlen Name und Anschrift des Händlers (Einstellungen → Marktplätze → OTTO).",
    );
  else if (!input.distributor.email && !input.distributor.url)
    problems.push("Für die Produktsicherheit braucht OTTO eine E-Mail oder Website des Händlers.");
  if (input.price <= 0) problems.push("Der Preis fehlt.");
  return problems;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Beschreibung (Text mit Absätzen) als HTML, wie OTTO es erlaubt */
export function ottoDescriptionHtml(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, " ")}</p>`)
    .join("");
}

function safetyAddress(contact: ProductSafetyContact, roles: string[]): Record<string, unknown> {
  return {
    name: contact.name.slice(0, 100),
    address: contact.address,
    ...(contact.regionCode ? { regionCode: contact.regionCode } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    ...(contact.url ? { url: contact.url } : {}),
    ...(contact.phone ? { phone: contact.phone.slice(0, 20) } : {}),
    roles,
  };
}

const sameContact = (a: ProductSafetyContact, b: ProductSafetyContact) =>
  a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
  a.address.trim().toLowerCase() === b.address.trim().toLowerCase();

/** Angaben zur Produktsicherheit (GPSR) bzw. zum Lebensmittelunternehmer */
export function ottoCompliance(input: {
  distributor: ProductSafetyContact | null;
  manufacturer: ProductSafetyContact | null;
  food: boolean;
}): Record<string, unknown> {
  const { distributor, manufacturer } = input;
  if (!distributor) return {};
  if (input.food)
    return {
      foodInformation: { addresses: [safetyAddress(distributor, ["FOOD_BUSINESS_OPERATOR"])] },
    };
  const addresses =
    manufacturer && !sameContact(manufacturer, distributor)
      ? [safetyAddress(distributor, ["DISTRIBUTOR"]), safetyAddress(manufacturer, ["MANUFACTURER"])]
      : [
          safetyAddress(
            distributor,
            manufacturer || distributor.role === "MANUFACTURER"
              ? ["DISTRIBUTOR", "MANUFACTURER"]
              : ["DISTRIBUTOR"],
          ),
        ];
  return { productSafety: { addresses } };
}

/** Eine Variante für Products V5 (POST /v5/products) */
export function ottoProductBody(input: OttoProductInput): Record<string, unknown> {
  const description = ottoDescriptionHtml(input.description);
  return {
    productReference: input.productReference.slice(0, 50),
    sku: input.sku,
    ean: input.ean ?? "",
    productDescription: {
      category: input.category,
      brandId: input.brandId,
      productLine: input.title.slice(0, 70),
      ...(description ? { description } : {}),
      ...(input.shopUrl ? { productUrl: input.shopUrl } : {}),
      attributes: Object.entries(input.attributes)
        .map(([name, values]) => ({ name, values: values.filter((v) => v.trim()) }))
        .filter((a) => a.values.length > 0),
    },
    mediaAssets: input.imageUrls.map((location) => ({ type: "IMAGE", location })),
    pricing: {
      standardPrice: { amount: input.price / 100, currency: OTTO_CURRENCY },
      vat: ottoVat(input.taxRate),
    },
    compliance: ottoCompliance(input),
  };
}

export interface OttoTask {
  id: string;
  state: "pending" | "done";
  failed: number;
}

function taskOf(
  data: {
    state?: string;
    failed?: number;
    links?: { rel?: string; href?: string }[];
  } | null,
): OttoTask {
  const self = data?.links?.find((l) => l.rel === "self")?.href ?? "";
  const id = self.split("/").filter(Boolean).pop() ?? "";
  if (!id) throw new OttoError("OTTO hat die Übertragung nicht angenommen (keine Vorgangsnummer).");
  return { id, state: data?.state === "done" ? "done" : "pending", failed: data?.failed ?? 0 };
}

/** Varianten übertragen – OTTO prüft sie danach in Ruhe (Vorgang abfragen mit ottoTask) */
export async function ottoUploadProducts(
  c: OttoCall,
  variations: Record<string, unknown>[],
): Promise<OttoTask> {
  const { data } = await call<Parameters<typeof taskOf>[0]>(
    c,
    "POST",
    "/v5/products",
    {},
    variations,
  );
  return taskOf(data);
}

export interface OttoTaskResult {
  state: "pending" | "done";
  /** Fehler je SKU */
  failed: Map<string, string>;
}

/** Stand einer Übertragung; fertig mit Fehlern je SKU */
export async function ottoTaskResult(c: OttoCall, id: string): Promise<OttoTaskResult> {
  const path = `/v5/products/update-tasks/${encodeURIComponent(id)}`;
  const { data } = await call<Parameters<typeof taskOf>[0]>(c, "GET", path);
  const task = taskOf({ ...data, links: [{ rel: "self", href: path }] });
  const failed = new Map<string, string>();
  if (task.state === "done" && task.failed > 0) {
    const { data: details } = await call<{
      results?: { variation?: string; errors?: { title?: string; jsonPath?: string }[] }[];
    }>(c, "GET", `${path}/failed`);
    for (const r of details?.results ?? []) {
      if (!r.variation) continue;
      failed.set(
        r.variation,
        (r.errors ?? [])
          .map((e) => [e.title, e.jsonPath ? `(${e.jsonPath})` : ""].join(" ").trim())
          .filter(Boolean)
          .join(" · ") || "OTTO hat die Variante abgelehnt.",
      );
    }
  }
  return { state: task.state, failed };
}

/** Preise ändern (asynchron bei OTTO; Fehler zeigt OTTO Partner Connect) */
export async function ottoUpdatePrices(
  c: OttoCall,
  items: { sku: string; price: number }[],
): Promise<void> {
  if (items.length === 0) return;
  await call(
    c,
    "POST",
    "/v5/products/prices",
    {},
    items.map((i) => ({
      sku: i.sku,
      standardPrice: { amount: i.price / 100, currency: OTTO_CURRENCY },
    })),
  );
}

/** Varianten bei OTTO an- oder abschalten (beenden = abschalten, OTTO löscht nicht) */
export async function ottoSetActive(
  c: OttoCall,
  items: { sku: string; active: boolean }[],
): Promise<void> {
  if (items.length === 0) return;
  await call(c, "POST", "/v5/products/active-status", {}, { status: items });
}

/** Höchstens so viele SKUs je Aufruf (Availability V1) */
export const OTTO_BATCH = 200;

/** Bestand setzen; Rückgabe: SKUs mit Fehler und Text */
export async function ottoSetQuantities(
  c: OttoCall,
  items: { sku: string; quantity: number }[],
): Promise<Map<string, string>> {
  const failed = new Map<string, string>();
  if (items.length === 0) return failed;
  const { data } = await call<{
    results?: { sku?: string }[];
    errors?: { detail?: string; title?: string }[];
  }>(
    c,
    "POST",
    "/v1/availability/quantities",
    {},
    items.map((i) => ({ sku: i.sku, quantity: Math.max(0, i.quantity) })),
  );
  // 207: nur ein Teil angenommen – was fehlt, bekommt den Fehlertext
  if (data?.errors?.length) {
    const ok = new Set((data.results ?? []).map((r) => r.sku));
    const text = [...new Set(data.errors.map((e) => e.detail || e.title).filter(Boolean))].join(
      " ",
    );
    for (const i of items) if (!ok.has(i.sku)) failed.set(i.sku, `OTTO: ${text}`);
  }
  return failed;
}

/** Versandprofil und Bearbeitungszeit je SKU (ohne Profil ist eine Variante nicht bestellbar) */
export async function ottoSetDelivery(
  c: OttoCall,
  items: { sku: string; shippingProfileId: string }[],
): Promise<void> {
  if (items.length === 0) return;
  await call(
    c,
    "POST",
    "/v1/availability/product-delivery-information",
    {},
    items.map((i) => ({
      sku: i.sku,
      shippingProfileId: i.shippingProfileId,
      processingTime: "DEFAULT",
    })),
  );
}

/* ---------- Bestellungen ---------- */

export interface OttoAmount {
  amount: number;
  currency: string;
}

export type OttoFulfillmentStatus =
  | "ANNOUNCED"
  | "PROCESSABLE"
  | "SENT"
  | "RETURNED"
  | "CANCELLED_BY_PARTNER"
  | "CANCELLED_BY_MARKETPLACE";

export interface OttoPositionItem {
  positionItemId: string;
  fulfillmentStatus: OttoFulfillmentStatus;
  itemValueGrossPrice: OttoAmount;
  itemValueReducedGrossPrice?: OttoAmount;
  product: { sku: string; productTitle: string; ean?: string; vatRate?: number };
}

export interface OttoAddress {
  salutation?: string;
  firstName?: string;
  lastName?: string;
  street?: string;
  houseNumber?: string;
  addition?: string;
  zipCode?: string;
  city?: string;
  countryCode?: string;
  email?: string;
  phoneNumber?: string;
}

export interface OttoOrder {
  salesOrderId: string;
  orderNumber: string;
  orderDate: string;
  lastModifiedDate?: string;
  positionItems: OttoPositionItem[];
  deliveryAddress?: OttoAddress;
  invoiceAddress?: OttoAddress;
  initialDeliveryFees?: { deliveryFeeAmount: OttoAmount; positionItemIds: string[] }[];
}

/** Geänderte Bestellungen seit `since` (alle Seiten); `until` = Beginn der Abfrage */
export async function ottoOrdersSince(
  c: OttoCall,
  since: Date,
): Promise<{ orders: OttoOrder[]; until: Date }> {
  const until = new Date();
  const orders: OttoOrder[] = [];
  let target: { path: string; query: Record<string, string> } = {
    path: "/v4/orders",
    query: {
      fromDate: since.toISOString(),
      orderColumnType: "LAST_MODIFIED_DATE",
      orderDirection: "ASC",
      limit: "128",
    },
  };
  for (let page = 0; page < PAGE_LIMIT; page++) {
    const { data } = await call<{
      resources?: OttoOrder[];
      links?: { rel?: string; href?: string }[];
    }>(c, "GET", target.path, target.query);
    orders.push(...(data?.resources ?? []));
    const next = nextLink(data?.links);
    if (!next) break;
    target = linkTarget(next, c.config.urls.api);
  }
  return { orders, until };
}

/** Eine Bestellung über ihre Bestellnummer */
export async function ottoOrder(c: OttoCall, orderNumber: string): Promise<OttoOrder> {
  const { data } = await call<OttoOrder>(c, "GET", `/v4/orders/${encodeURIComponent(orderNumber)}`);
  if (!data) throw new OttoError(`OTTO kennt die Bestellung ${orderNumber} nicht.`);
  return data;
}

/** Wie wawisys eine OTTO-Bestellung behandelt */
export type OttoOrderState = "import" | "wait" | "cancelled";

const ACTIVE: OttoFulfillmentStatus[] = ["PROCESSABLE", "SENT", "RETURNED"];

export function ottoOrderState(order: OttoOrder): OttoOrderState {
  const items = order.positionItems ?? [];
  // ANNOUNCED: noch nicht bezahlt bzw. freigegeben, ohne sichtbare Adresse – warten
  if (items.some((i) => i.fulfillmentStatus === "ANNOUNCED")) return "wait";
  if (items.length > 0 && !items.some((i) => ACTIVE.includes(i.fulfillmentStatus)))
    return "cancelled";
  return "import";
}

export function centsFromOtto(amount: OttoAmount | undefined): number {
  return amount ? Math.round(Number(amount.amount) * 100) : 0;
}

/** ISO-3166 Alpha-3 (OTTO) ↔ Alpha-2 (wawisys) für die Länder, die vorkommen */
const ALPHA3: Record<string, string> = {
  DEU: "DE",
  AUT: "AT",
  CHE: "CH",
  NLD: "NL",
  BEL: "BE",
  LUX: "LU",
  FRA: "FR",
  ITA: "IT",
  ESP: "ES",
  POL: "PL",
  CZE: "CZ",
  DNK: "DK",
  SWE: "SE",
};

export function countryFromOtto(code: string | undefined): string {
  if (!code) return "DE";
  if (code.length === 2) return code.toUpperCase();
  return ALPHA3[code.toUpperCase()] ?? "DE";
}

export function countryToOtto(code: string): string {
  const upper = code.toUpperCase();
  return Object.entries(ALPHA3).find(([, two]) => two === upper)?.[0] ?? "DEU";
}

function addressOf(a: OttoAddress | undefined): Address {
  const name = [a?.firstName, a?.lastName].filter(Boolean).join(" ").trim();
  return {
    name,
    street: [a?.street, a?.houseNumber].filter(Boolean).join(" ").trim(),
    ...(a?.addition ? { street2: a.addition } : {}),
    postalCode: a?.zipCode ?? "",
    city: a?.city ?? "",
    country: countryFromOtto(a?.countryCode),
  };
}

/**
 * OTTO-Bestellung → Bestellung in wawisys. OTTO führt jedes Stück als eigene Position; wawisys
 * fasst sie je SKU zusammen. Stornierte Positionen fallen weg. Beträge in Cent brutto.
 */
export function normalizeOttoOrder(order: OttoOrder): MarketplaceOrder {
  const active = (order.positionItems ?? []).filter((i) => ACTIVE.includes(i.fulfillmentStatus));
  const bySku = new Map<string, MarketplaceOrderLine>();
  for (const item of active) {
    const sku = item.product?.sku ?? "";
    const value = centsFromOtto(item.itemValueReducedGrossPrice ?? item.itemValueGrossPrice);
    const line = bySku.get(sku);
    if (line) {
      line.quantity += 1;
      line.lineTotal += value;
    } else
      bySku.set(sku, {
        lineItemId: item.positionItemId,
        sku,
        title: item.product?.productTitle ?? sku,
        quantity: 1,
        lineTotal: value,
      });
  }
  const activeIds = new Set(active.map((i) => i.positionItemId));
  const shippingCost = (order.initialDeliveryFees ?? [])
    .filter((f) => f.positionItemIds.some((id) => activeIds.has(id)))
    .reduce((sum, f) => sum + centsFromOtto(f.deliveryFeeAmount), 0);
  const shipping = addressOf(order.deliveryAddress);
  const billing = order.invoiceAddress ? addressOf(order.invoiceAddress) : shipping;
  return {
    orderId: order.orderNumber,
    createdAt: new Date(order.orderDate),
    buyer: "",
    // Lieferadresse: E-Mail im Klartext; Rechnungsadresse: nur eine Weiterleitungsadresse von OTTO
    email: order.deliveryAddress?.email || order.invoiceAddress?.email || "",
    phone: order.deliveryAddress?.phoneNumber || null,
    billingAddress: billing,
    shippingAddress: shipping,
    note: "",
    lines: [...bySku.values()],
    shippingCost,
  };
}

/* ---------- Versand ---------- */

/** Versanddienst in wawisys → OTTO; null = bei OTTO nicht vorgesehen */
export function ottoCarrier(carrier: string | null): string | null {
  switch (carrier) {
    case "dhl":
      return "DHL";
    case "dpd":
      return "DPD";
    case "gls":
      return "GLS";
    case "hermes":
      return "HERMES";
    case "ups":
      return "UPS";
    default:
      return null;
  }
}

/** Dienste für die Retoure: OTTO nimmt nur DHL, GLS und Hermes */
export const OTTO_RETURN_CARRIERS = { dhl: "DHL", gls: "GLS", hermes: "HERMES" } as const;
export type OttoReturnCarrier = keyof typeof OTTO_RETURN_CARRIERS;

/**
 * Positionen für eine Sendung: alle noch offenen (PROCESSABLE) oder je SKU so viele, wie die
 * Teilsendung enthält. Reicht es nicht, ist das ein Fehler.
 */
export function ottoShipmentPositions(
  order: OttoOrder,
  items: { sku: string; quantity: number }[] | null,
): { positionItemId: string; salesOrderId: string }[] {
  const open = (order.positionItems ?? []).filter((i) => i.fulfillmentStatus === "PROCESSABLE");
  const pick = (list: OttoPositionItem[]) =>
    list.map((i) => ({ positionItemId: i.positionItemId, salesOrderId: order.salesOrderId }));
  if (!items) {
    if (open.length === 0)
      throw new OttoError("Bei OTTO ist keine Position der Bestellung mehr offen.");
    return pick(open);
  }
  const chosen: OttoPositionItem[] = [];
  for (const item of items) {
    const candidates = open.filter((i) => i.product?.sku === item.sku && !chosen.includes(i));
    if (candidates.length < item.quantity)
      throw new OttoError(`Bei OTTO sind von ${item.sku} keine ${item.quantity} Stück mehr offen.`);
    chosen.push(...candidates.slice(0, item.quantity));
  }
  return pick(chosen);
}

export interface OttoShipmentInput {
  carrier: string;
  trackingNumber: string;
  returnCarrier: string;
  returnTrackingNumber: string;
  shippedAt: Date;
  from: { city: string; postalCode: string; country: string };
  positions: { positionItemId: string; salesOrderId: string }[];
}

export function ottoShipmentBody(input: OttoShipmentInput): Record<string, unknown> {
  return {
    trackingKey: { carrier: input.carrier, trackingNumber: input.trackingNumber },
    shipDate: input.shippedAt.toISOString(),
    shipFromAddress: {
      city: input.from.city.slice(0, 60),
      countryCode: countryToOtto(input.from.country),
      zipCode: input.from.postalCode.slice(0, 10),
    },
    positionItems: input.positions.map((p) => ({
      ...p,
      returnTrackingKey: {
        carrier: input.returnCarrier,
        trackingNumber: input.returnTrackingNumber,
      },
    })),
  };
}

/** Versand melden – damit gelten die Positionen bei OTTO als versendet */
export async function ottoCreateShipment(c: OttoCall, input: OttoShipmentInput): Promise<string> {
  const { data } = await call<{ shipmentId?: string }>(
    c,
    "POST",
    "/v1/shipments",
    {},
    ottoShipmentBody(input),
  );
  return data?.shipmentId ?? "";
}
