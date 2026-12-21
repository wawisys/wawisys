import type { CustomerInput } from "@wawisys/db";
import { isValidEan, MAX_OPTIONS, MAX_VARIANTS, TAX_RATES } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";
import { htmlToText, type MappedProduct } from "./shopify.js";

/*
 * weclapp als Quelle (Sprint E2). REST-API v2 unter https://<firma>.weclapp.com/webapp/api/v2,
 * Header AuthenticationToken mit dem API-Token eines Benutzers – am besten eines eigenen mit
 * Rolle nur „Lesen“. Varianten sind eigene Artikel, die ein Variantenartikel mit Merkmalen
 * zusammenfasst. Preise hängen an Vertriebskanälen (NET1 … / GROSS1 …). Bilder gibt es nur mit
 * Token. weclapp hat keinen eigenen Shop, also keine alten Adressen.
 */

export interface WeclappCredentials {
  token: string;
}

export class WeclappError extends Error {}

type Fetch = typeof fetch;

const PAGE_SIZE = 100;
/**
 * Lagerartikel, einfache Artikel und Verkaufsstücklisten (→ Set, Phase J); Dienstleistungen,
 * Versandkosten und Fertigungsstücklisten sind keine Ware im Shop
 */
const SALES_BOM = "SALES_BILL_OF_MATERIAL";
const PRODUCT_TYPES = ["STORABLE", "BASIC", SALES_BOM];

/** Position einer Stückliste – Feldname in der Doku nicht prüfbar, daher beide Varianten */
interface WeclappBomItem {
  articleId?: string;
  quantity?: string | number;
}

export interface WeclappArticle {
  id: string;
  articleNumber: string;
  name?: string;
  description?: string;
  shortDescription1?: string;
  ean?: string;
  active?: boolean;
  articleType?: string;
  articleCategoryId?: string;
  taxRateType?: string;
  articlePrices?: {
    price: string;
    currencyId?: string;
    salesChannel?: string;
    customerId?: string;
    priceScaleValue?: string;
    startDate?: number;
    endDate?: number;
  }[];
  articleImages?: { id: string; fileName?: string; mainImage?: boolean }[];
  /** Verkaufsstückliste: enthaltene Artikel mit Menge */
  salesBillOfMaterialItems?: WeclappBomItem[];
  billOfMaterialItems?: WeclappBomItem[];
}

export interface WeclappVariantArticle {
  id: string;
  primaryArticleId?: string;
  variantArticleName?: string;
  variantArticleNumber: string;
  variants?: { articleId: string; positionNumber?: number; attributeOptions?: { id: string }[] }[];
}

export interface WeclappAttribute {
  id: string;
  name: string;
  attributeOptions?: { id: string; name: string }[];
}

export interface WeclappParty {
  id: string;
  customerNumber?: string;
  partyType?: "ORGANIZATION" | "PERSON";
  company?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  mobilePhone1?: string;
  invoiceAddressId?: string;
  deliveryAddressId?: string;
  primaryAddressId?: string;
  addresses?: {
    id: string;
    company?: string;
    firstName?: string;
    lastName?: string;
    street1?: string;
    street2?: string;
    zipcode?: string;
    city?: string;
    countryCode?: string;
    phoneNumber?: string;
    primaryAddress?: boolean;
    invoiceAddress?: boolean;
    deliveryAddress?: boolean;
  }[];
}

export interface WeclappInfo {
  name: string;
  currency: string;
  products: number;
}

/** Was der Import einmal vorab lädt: Kategorien, Merkmale, Steuersätze, Bestand, Kanal */
export interface WeclappContext {
  currencyId: string | null;
  /** Vertriebskanal der Preise, z. B. GROSS1 oder NET1 */
  channel: string;
  categories: Map<string, string>;
  attributes: Map<string, { attribute: string; option: string; position: number }>;
  taxRates: Map<string, number>;
  stock: Map<string, number>;
}

/** „firma“, „firma.weclapp.com“ oder die ganze Adresse → https://firma.weclapp.com */
export function normalizeWeclappUrl(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  const host = raw
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.weclapp\.com$/, "");
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(host)) return null;
  return `https://${host}.weclapp.com`;
}

export class WeclappClient {
  constructor(
    private readonly baseUrl: string,
    private readonly credentials: WeclappCredentials,
    private readonly fetchImpl: Fetch = fetch,
    private readonly sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  get authHeaders(): Record<string, string> {
    return { AuthenticationToken: this.credentials.token };
  }

  /** Bild-URL; laden nur mit authHeaders */
  imageUrl(articleId: string, imageId: string): string {
    return `${this.baseUrl}/webapp/api/v2/article/id/${encodeURIComponent(articleId)}/downloadArticleImage?articleImageId=${encodeURIComponent(imageId)}`;
  }

  async request<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}/webapp/api/v2/${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    // Bei Last stellt weclapp Anfragen bis 30 s in eine Warteschlange, danach 429
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(url, {
        headers: { ...this.authHeaders, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(90_000),
      });
      if (res.status === 429 && attempt < 4) {
        await this.sleep(2000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401) throw new WeclappError("weclapp kennt dieses API-Token nicht.");
      if (res.status === 403) {
        throw new WeclappError(
          "weclapp verweigert den Zugriff – der Rolle des Benutzers fehlen Leserechte (Artikel, Lager, Kunden; fürs Archiv auch Aufträge und Rechnungen).",
        );
      }
      if (res.status === 404 && path === "user/currentUser") {
        throw new WeclappError("Unter dieser Adresse antwortet keine weclapp-API.");
      }
      const body = (await res.json().catch(() => null)) as
        T | { error?: string; detail?: string } | null;
      if (!res.ok || body === null) {
        const detail =
          body && typeof body === "object" && "detail" in body ? body.detail : undefined;
        throw new WeclappError(
          `weclapp antwortet mit Fehler ${res.status}${detail ? `: ${detail}` : ""}.`,
        );
      }
      return body as T;
    }
  }

  /** Datei (z. B. Rechnungs-PDF) als Bytes; null, wenn weclapp keine hat (404) */
  async download(path: string): Promise<Uint8Array | null> {
    const url = new URL(`${this.baseUrl}/webapp/api/v2/${path}`);
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(url, {
        headers: { ...this.authHeaders, Accept: "application/pdf, application/octet-stream" },
        redirect: "error",
        signal: AbortSignal.timeout(90_000),
      });
      if (res.status === 429 && attempt < 4) {
        await this.sleep(2000 * 2 ** attempt);
        continue;
      }
      if (res.status === 404 || res.status === 204) return null;
      if (!res.ok)
        throw new WeclappError(`weclapp antwortet beim Download mit Fehler ${res.status}.`);
      return new Uint8Array(await res.arrayBuffer());
    }
  }

  /** Seitenweise lesen; für Quellen außerhalb dieser Datei (Archiv) */
  pagesOf<T>(path: string, query: Record<string, string | number> = {}): AsyncGenerator<T[]> {
    return this.pages<T>(path, query);
  }

  allOf<T>(path: string, query: Record<string, string | number> = {}): Promise<T[]> {
    return this.all<T>(path, query);
  }

  private async *pages<T>(path: string, query: Record<string, string | number> = {}) {
    for (let page = 1; ; page++) {
      const { result } = await this.request<{ result: T[] }>(path, {
        ...query,
        page,
        pageSize: PAGE_SIZE,
      });
      yield result;
      if (result.length < PAGE_SIZE) return;
    }
  }

  private async all<T>(path: string, query: Record<string, string | number> = {}) {
    const items: T[] = [];
    for await (const page of this.pages<T>(path, query)) items.push(...page);
    return items;
  }

  private productQuery() {
    return { "articleType-in": JSON.stringify(PRODUCT_TYPES) };
  }

  async info(): Promise<WeclappInfo> {
    await this.request("user/currentUser");
    const [currency, count] = await Promise.all([
      this.request<{ result?: { name?: string } }>("currency/companyCurrency").catch(() => null),
      this.request<{ result: number }>("article/count", this.productQuery()),
    ]);
    return {
      name: new URL(this.baseUrl).hostname.replace(/\.weclapp\.com$/, ""),
      currency: currency?.result?.name ?? "EUR",
      products: count.result,
    };
  }

  async context(): Promise<WeclappContext> {
    const [currency, channels, categories, attributes] = await Promise.all([
      this.request<{ result?: { id?: string } }>("currency/companyCurrency").catch(() => null),
      this.request<{ result: { key: string }[] }>("salesChannel/activeSalesChannels").catch(() => ({
        result: [],
      })),
      this.all<{ id: string; name: string }>("articleCategory"),
      this.all<WeclappAttribute>("variantArticleAttribute"),
    ]);
    const keys = channels.result.map((c) => c.key);
    // Bruttopreise sind für den Shop direkt richtig; sonst der erste Nettokanal
    const channel = keys.includes("GROSS1") ? "GROSS1" : keys.includes("NET1") ? "NET1" : "NET1";
    const taxRates = new Map<string, number>();
    for (const type of ["STANDARD", "REDUCED", "ZERO"]) {
      const tax = await this.request<{ result?: { taxValue?: string } }>("tax/findSalesTax", {
        taxRateType: type,
        dispatchCountryCode: "DE",
        recipientCountryCode: "DE",
        partyType: "PERSON",
      }).catch(() => null);
      const value = Number.parseFloat(tax?.result?.taxValue ?? "");
      if (Number.isFinite(value)) taxRates.set(type, value);
    }
    const stock = new Map<string, number>();
    for await (const page of this.pages<{ articleId: string; quantity: string }>(
      "warehouseStock",
    )) {
      for (const row of page) {
        const quantity = Number.parseFloat(row.quantity);
        if (Number.isFinite(quantity)) {
          stock.set(row.articleId, (stock.get(row.articleId) ?? 0) + quantity);
        }
      }
    }
    const options = new Map<string, { attribute: string; option: string; position: number }>();
    for (const [position, attribute] of attributes.entries()) {
      for (const option of attribute.attributeOptions ?? []) {
        options.set(option.id, { attribute: attribute.name, option: option.name, position });
      }
    }
    return {
      currencyId: currency?.result?.id ?? null,
      channel,
      categories: new Map(categories.map((c) => [c.id, c.name])),
      attributes: options,
      taxRates,
      stock,
    };
  }

  variantArticles(): Promise<WeclappVariantArticle[]> {
    return this.all<WeclappVariantArticle>("variantArticle");
  }

  /** Artikel seitenweise (nur Waren, keine Dienstleistungen) */
  articles(): AsyncGenerator<WeclappArticle[]> {
    return this.pages<WeclappArticle>("article", { ...this.productQuery(), sort: "articleNumber" });
  }

  async articlesById(ids: string[]): Promise<WeclappArticle[]> {
    if (ids.length === 0) return [];
    const { result } = await this.request<{ result: WeclappArticle[] }>("article", {
      "id-in": JSON.stringify(ids),
      pageSize: Math.min(1000, ids.length),
    });
    return result;
  }

  customers(): AsyncGenerator<WeclappParty[]> {
    return this.pages<WeclappParty>("party", { "customer-eq": "true", sort: "customerNumber" });
  }
}

// ---------------------------------------------------------------- Abbildung

function grossPrice(
  article: WeclappArticle,
  context: WeclappContext,
  rate: number,
  now: number,
): number | null {
  const prices = (article.articlePrices ?? []).filter(
    (p) =>
      !p.customerId &&
      (!p.priceScaleValue || Number.parseFloat(p.priceScaleValue) <= 1) &&
      (!context.currencyId || !p.currencyId || p.currencyId === context.currencyId) &&
      (!p.startDate || p.startDate <= now) &&
      (!p.endDate || p.endDate >= now),
  );
  const pick = (channel: string) => prices.find((p) => (p.salesChannel ?? "NET1") === channel);
  const gross = pick("GROSS1");
  if (gross) return Math.round(Number.parseFloat(gross.price) * 100);
  const net = pick(context.channel) ?? pick("NET1");
  if (!net) return null;
  return Math.round(Number.parseFloat(net.price) * (100 + rate));
}

export function mapWeclappProducts(
  articles: WeclappArticle[],
  context: WeclappContext,
  options: { defaultTaxRate: number; imageUrl: (articleId: string, imageId: string) => string },
  variant?: WeclappVariantArticle,
  now = Date.now(),
): MappedProduct & { oldPaths: string[]; categoryOldPaths: string[] } {
  const warnings: string[] = [];
  const first = articles[0]!;
  const title = (variant?.variantArticleName ?? first.name ?? "").trim() || first.articleNumber;
  const label = `„${title}“`;
  const rateOf = (a: WeclappArticle) => {
    const rate = context.taxRates.get(a.taxRateType ?? "STANDARD");
    if (rate === undefined) return options.defaultTaxRate;
    if (!(TAX_RATES as readonly number[]).includes(rate)) {
      warnings.push(
        `${label}: Steuersatz ${rate} % gibt es hier nicht, ${options.defaultTaxRate} % gesetzt.`,
      );
      return options.defaultTaxRate;
    }
    return rate;
  };
  const ean = (raw: string | undefined) => {
    const value = raw?.trim() || null;
    if (value && !isValidEan(value)) {
      warnings.push(`${label}: ${value} ist keine gültige EAN und wird weggelassen.`);
      return null;
    }
    return value;
  };
  const stockOf = (a: WeclappArticle) => {
    const n = context.stock.get(a.id);
    return n === undefined ? 0 : Math.max(0, Math.floor(n));
  };
  const images: MappedProduct["images"] = [];
  const addImages = (a: WeclappArticle, variantSku?: string) => {
    const sorted = [...(a.articleImages ?? [])].sort(
      (x, y) => Number(y.mainImage ?? false) - Number(x.mainImage ?? false),
    );
    for (const image of sorted) {
      images.push({
        id: image.id,
        url: options.imageUrl(a.id, image.id),
        alt: "",
        ...(variantSku ? { variantSku } : {}),
      });
    }
  };

  let groupOptions: ImportGroup["options"] = [];
  let variants: ImportGroup["variants"];
  if (!variant) {
    addImages(first);
    const rate = rateOf(first);
    variants = [
      {
        line: 0,
        sku: first.articleNumber,
        ean: ean(first.ean),
        priceGross: grossPrice(first, context, rate, now),
        taxRate: rate,
        optionValues: {},
        stock: stockOf(first),
        minStock: null,
        weight: null,
      },
    ];
  } else {
    const byId = new Map(articles.map((a) => [a.id, a]));
    const members = [...(variant.variants ?? [])]
      .sort((a, b) => (a.positionNumber ?? 0) - (b.positionNumber ?? 0))
      .filter((m) => byId.has(m.articleId));
    const groups = new Map<string, { position: number; values: string[] }>();
    const valuesOf = (m: (typeof members)[number]) =>
      (m.attributeOptions ?? [])
        .map((o) => context.attributes.get(o.id))
        .filter((o): o is NonNullable<typeof o> => Boolean(o));
    for (const m of members) {
      for (const o of valuesOf(m)) {
        const entry = groups.get(o.attribute) ?? { position: o.position, values: [] };
        if (!entry.values.includes(o.option)) entry.values.push(o.option);
        groups.set(o.attribute, entry);
      }
    }
    const ordered = [...groups.entries()].sort((a, b) => a[1].position - b[1].position);
    if (ordered.length > MAX_OPTIONS) {
      warnings.push(`${label}: mehr als ${MAX_OPTIONS} Merkmale, nur die ersten übernommen.`);
    }
    groupOptions = ordered.slice(0, MAX_OPTIONS).map(([name, g]) => ({ name, values: g.values }));
    const names = new Set(groupOptions.map((o) => o.name));
    if (members.length > MAX_VARIANTS) {
      warnings.push(`${label}: ${members.length} Varianten, übernommen werden ${MAX_VARIANTS}.`);
    }
    variants = members.slice(0, MAX_VARIANTS).map((m) => {
      const a = byId.get(m.articleId)!;
      addImages(a, a.articleNumber);
      const rate = rateOf(a);
      return {
        line: 0,
        sku: a.articleNumber,
        ean: ean(a.ean),
        priceGross: grossPrice(a, context, rate, now),
        taxRate: rate,
        optionValues: Object.fromEntries(
          valuesOf(m)
            .filter((o) => names.has(o.attribute))
            .map((o) => [o.attribute, o.option]),
        ),
        stock: stockOf(a),
        minStock: null,
        weight: null,
      };
    });
  }
  for (const v of variants) {
    if (v.priceGross === null) warnings.push(`${label} (${v.sku}): kein Verkaufspreis gefunden.`);
  }
  // Verkaufsstückliste → Set (J): kein eigener Bestand, Inhalt sind andere weclapp-Artikel
  const isSet = !variant && first.articleType === SALES_BOM;
  const setComponents = isSet
    ? (first.salesBillOfMaterialItems ?? first.billOfMaterialItems ?? []).flatMap((b) => {
        const quantity = Math.round(Number(b.quantity ?? 1));
        return b.articleId && quantity > 0 ? [{ ref: b.articleId, quantity }] : [];
      })
    : [];
  if (isSet) {
    for (const v of variants) v.stock = null;
    if (setComponents.length === 0)
      warnings.push(`${label}: Stückliste ohne lesbaren Inhalt – als leeres Set übernommen.`);
  }
  const main = variant ? (articles.find((a) => a.id === variant.primaryArticleId) ?? first) : first;
  return {
    group: {
      key: variant ? `v${variant.id}` : first.id,
      line: 0,
      slug: null,
      title,
      description: htmlToText(main.description || main.shortDescription1 || ""),
      category: (main.articleCategoryId && context.categories.get(main.articleCategoryId)) || null,
      active: articles.some((a) => a.active !== false),
      options: groupOptions,
      variants,
    },
    images,
    collection: null,
    warnings,
    oldPaths: [],
    categoryOldPaths: [],
    variantRefs: Object.fromEntries(
      (variant ? articles : [first])
        .filter((a) => variants.some((v) => v.sku === a.articleNumber))
        .map((a) => [a.id, a.articleNumber]),
    ),
    ...(isSet ? { setComponents } : {}),
  };
}

export function mapWeclappCustomer(party: WeclappParty): CustomerInput | null {
  const email = party.email?.trim().toLowerCase() || null;
  if (!email) return null;
  const addresses = party.addresses ?? [];
  const find = (id: string | undefined, flag: "invoiceAddress" | "deliveryAddress") =>
    addresses.find((a) => a.id === id) ??
    addresses.find((a) => a[flag]) ??
    addresses.find((a) => a.id === party.primaryAddressId || a.primaryAddress);
  const toAddress = (a: (typeof addresses)[number] | undefined) => {
    if (!a?.street1 || !a.zipcode || !a.city) return null;
    const name =
      [a.firstName ?? party.firstName, a.lastName ?? party.lastName].filter(Boolean).join(" ") ||
      a.company ||
      party.company ||
      email;
    return {
      name,
      ...(a.company && a.company !== name ? { company: a.company } : {}),
      street: a.street1,
      ...(a.street2 ? { street2: a.street2 } : {}),
      postalCode: a.zipcode,
      city: a.city,
      country: a.countryCode ?? "DE",
    };
  };
  const billing = find(party.invoiceAddressId, "invoiceAddress");
  const shipping = find(party.deliveryAddressId, "deliveryAddress");
  const billingAddress = toAddress(billing);
  const shippingAddress = shipping && shipping.id !== billing?.id ? toAddress(shipping) : null;
  return {
    email,
    firstName: party.firstName ?? "",
    lastName: party.lastName ?? "",
    company: party.company || null,
    phone: party.phone || party.mobilePhone1 || billing?.phoneNumber || null,
    billingAddress,
    shippingAddress,
    note: `Aus weclapp übernommen${party.customerNumber ? ` (Kundennummer ${party.customerNumber})` : ""}`,
  };
}
