import type { Address, CustomerInput } from "@wawisys/db";
import { isValidEan, MAX_OPTIONS, MAX_VARIANTS } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";

/*
 * Shopify als Quelle (Sprint E1, ENTSCHEIDUNGEN.md, Punkt 23). Nur lesend über die Admin
 * GraphQL API. Zugang: Client-ID und -Secret einer App aus dem Dev Dashboard des Händlers
 * (Client Credentials Grant, Token 24 h) oder das Token einer alten Admin-App (`shpat_…`).
 * Die Abfragen sind gegen das Schema 2026-07 geprüft.
 */

export const SHOPIFY_API_VERSION = "2026-07";

export type ShopifyCredentials =
  | { kind: "client"; clientId: string; clientSecret: string }
  | { kind: "token"; accessToken: string };

export class ShopifyError extends Error {}

type Fetch = typeof fetch;

/** „nordfaden“, „nordfaden.myshopify.com“ oder die Admin-URL → „nordfaden.myshopify.com“ */
export function normalizeShopDomain(input: string): string | null {
  const raw = input.trim().toLowerCase();
  const store = /admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/.exec(raw)?.[1];
  const host = store
    ? `${store}.myshopify.com`
    : raw.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const name = host.endsWith(".myshopify.com") ? host.slice(0, -".myshopify.com".length) : host;
  return /^[a-z0-9][a-z0-9-]{0,60}$/.test(name) ? `${name}.myshopify.com` : null;
}

/** Token holen: alte Admin-App direkt, Dev-Dashboard-App per Client Credentials Grant */
export async function getAccessToken(
  shopDomain: string,
  credentials: ShopifyCredentials,
  fetchImpl: Fetch = fetch,
  /** Nur für Tests gegen einen nachgebauten Shopify-Server */
  baseUrl = `https://${shopDomain}`,
): Promise<string> {
  if (credentials.kind === "token") return credentials.accessToken;
  const res = await fetchImpl(`${baseUrl}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  } | null;
  if (res.ok && body?.access_token) return body.access_token;
  const detail = `${body?.error ?? ""} ${body?.error_description ?? ""}`;
  if (/shop_not_permitted/.test(detail)) {
    throw new ShopifyError(
      "Shopify lässt den Zugang für diesen Shop nicht zu: App und Shop müssen in derselben Organisation im Dev Dashboard liegen.",
    );
  }
  if (res.status === 400 || res.status === 401) {
    throw new ShopifyError("Shopify kennt diese Client-ID oder dieses Secret nicht.");
  }
  if (res.status === 404) throw new ShopifyError("Diesen Shop gibt es bei Shopify nicht.");
  throw new ShopifyError(`Shopify antwortet mit Fehler ${res.status}.`);
}

const SHOP_QUERY = `query Shop {
  shop { name currencyCode taxesIncluded myshopifyDomain }
  productsCount { count }
  customersCount { count }
}`;

// 8 Artikel × (100 Varianten + 20 Bilder) bleibt unter Shopifys Grenze von 1000 Punkten je Abfrage
const PRODUCTS_QUERY = `query Products($cursor: String) {
  products(first: 8, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id handle title descriptionHtml status productType
      options { name optionValues { name } }
      collections(first: 1) { nodes { handle title } }
      media(first: 20) { nodes { ... on MediaImage { id alt image { url width height } } } }
      variantsCount { count }
      variants(first: 100) {
        nodes { id sku barcode price inventoryQuantity selectedOptions { name value } }
      }
    }
  }
}`;

const CUSTOMERS_QUERY = `query Customers($cursor: String) {
  customers(first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id firstName lastName
      defaultEmailAddress { emailAddress }
      defaultPhoneNumber { phoneNumber }
      defaultAddress { firstName lastName company address1 address2 zip city countryCodeV2 }
    }
  }
}`;

const COLLECTIONS_QUERY = `query Collections($cursor: String) {
  collections(first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes { handle title }
  }
}`;

export interface ShopInfo {
  name: string;
  currencyCode: string;
  taxesIncluded: boolean;
  myshopifyDomain: string;
  products: number;
  customers: number | null;
}

export interface ShopifyProduct {
  id: string;
  handle: string;
  title: string;
  descriptionHtml: string;
  status: "ACTIVE" | "DRAFT" | "ARCHIVED" | "UNLISTED";
  productType: string;
  options: { name: string; optionValues: { name: string }[] }[];
  collections: { nodes: { handle: string; title: string }[] };
  media: { nodes: ({ id: string; alt: string | null; image: { url: string } | null } | object)[] };
  variantsCount: { count: number } | null;
  variants: {
    nodes: {
      id: string;
      sku: string | null;
      barcode: string | null;
      price: string;
      inventoryQuantity: number | null;
      selectedOptions: { name: string; value: string }[];
    }[];
  };
}

export interface ShopifyCustomer {
  id: string;
  firstName: string | null;
  lastName: string | null;
  defaultEmailAddress: { emailAddress: string | null } | null;
  defaultPhoneNumber: { phoneNumber: string | null } | null;
  defaultAddress: {
    firstName: string | null;
    lastName: string | null;
    company: string | null;
    address1: string | null;
    address2: string | null;
    zip: string | null;
    city: string | null;
    countryCodeV2: string | null;
  } | null;
}

type Page<T> = { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: T[] };

export class ShopifyClient {
  constructor(
    shopDomain: string,
    private readonly token: string,
    private readonly fetchImpl: Fetch = fetch,
    private readonly wait: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
    /** Nur für Tests gegen einen nachgebauten Shopify-Server */
    private readonly baseUrl = `https://${shopDomain}`,
  ) {}

  /** GraphQL-Abfrage; bei Drosselung (THROTTLED, 429) wartet sie und versucht es erneut */
  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetchImpl(
        `${this.baseUrl}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": this.token },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(30_000),
        },
      );
      if (res.status === 401 || res.status === 403) {
        throw new ShopifyError(
          "Shopify verweigert den Zugriff – Zugang oder Berechtigungen prüfen.",
        );
      }
      const body = (await res.json().catch(() => null)) as {
        data?: T;
        errors?: { message: string; extensions?: { code?: string } }[];
      } | null;
      const throttled =
        res.status === 429 || body?.errors?.some((e) => e.extensions?.code === "THROTTLED");
      if (throttled && attempt < 6) {
        await this.wait(2000 * attempt);
        continue;
      }
      if (!res.ok || !body?.data || body.errors?.length) {
        const message = body?.errors?.map((e) => e.message).join("; ") ?? `HTTP ${res.status}`;
        // Fehlende Berechtigung, z. B. read_customers ohne Freigabe für Kundendaten
        if (/access denied|ACCESS_DENIED/i.test(message)) {
          throw new ShopifyError(`Shopify verweigert den Zugriff: ${message}`);
        }
        throw new ShopifyError(`Shopify-Abfrage fehlgeschlagen: ${message}`);
      }
      return body.data;
    }
  }

  async shopInfo(): Promise<ShopInfo> {
    const data = await this.query<{
      shop: Omit<ShopInfo, "products" | "customers">;
      productsCount: { count: number } | null;
      customersCount: { count: number } | null;
    }>(SHOP_QUERY).catch(async (error: unknown) => {
      // Ohne read_customers schlägt customersCount fehl – dann ohne Kundenzahl
      if (!(error instanceof ShopifyError) || !/verweigert/.test(error.message)) throw error;
      return this.query<{
        shop: Omit<ShopInfo, "products" | "customers">;
        productsCount: { count: number } | null;
        customersCount: null;
      }>(SHOP_QUERY.replace("customersCount { count }", ""));
    });
    return {
      ...data.shop,
      products: data.productsCount?.count ?? 0,
      customers: data.customersCount?.count ?? null,
    };
  }

  private async *pages<T>(query: string, key: string): AsyncGenerator<T[]> {
    let cursor: string | null = null;
    for (;;) {
      const data: Record<string, Page<T>> = await this.query(query, { cursor });
      const page = data[key]!;
      yield page.nodes;
      if (!page.pageInfo.hasNextPage) return;
      cursor = page.pageInfo.endCursor;
    }
  }

  products(): AsyncGenerator<ShopifyProduct[]> {
    return this.pages<ShopifyProduct>(PRODUCTS_QUERY, "products");
  }

  customers(): AsyncGenerator<ShopifyCustomer[]> {
    return this.pages<ShopifyCustomer>(CUSTOMERS_QUERY, "customers");
  }

  collections(): AsyncGenerator<{ handle: string; title: string }[]> {
    return this.pages(COLLECTIONS_QUERY, "collections");
  }
}

// ---------------------------------------------------------------- Abbildung

/** Produktbeschreibung als einfacher Text: Absätze und Umbrüche bleiben, HTML fällt weg */
export function htmlToText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|h[1-6]|li|tr)\s*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface MapOptions {
  defaultTaxRate: number;
  taxByType: Record<string, number>;
  /** Shopify-Einstellung „Preise inkl. Steuern“; sonst sind die Preise netto */
  taxesIncluded: boolean;
}

export interface MappedProduct {
  group: ImportGroup;
  /** variantSku: Bild gehört zu dieser Variante (WooCommerce) */
  images: { id: string; url: string; alt: string; variantSku?: string }[];
  collection: { handle: string; title: string } | null;
  warnings: string[];
  /**
   * Set (Phase J): Inhalt als Verweise auf Varianten der Quelle mit Menge. Aufgelöst wird am Ende
   * des Imports über `variantRefs` aller Artikel (der Inhalt kann später kommen als das Set).
   */
  setComponents?: { ref: string; quantity: number }[];
  /** Quell-ID je Variante dieses Artikels → SKU; nur Quellen mit Sets liefern das */
  variantRefs?: Record<string, string>;
}

/** „Default Title“ ist Shopifys Platzhalter für Artikel ohne Varianten */
const isDefaultOption = (o: { name: string; optionValues: { name: string }[] }) =>
  o.name === "Title" && o.optionValues.length === 1 && o.optionValues[0]!.name === "Default Title";

const numericId = (gid: string) => gid.split("/").pop() ?? gid;

export function mapProduct(product: ShopifyProduct, options: MapOptions): MappedProduct {
  const warnings: string[] = [];
  const label = `„${product.title}“`;
  const productOptions = product.options.filter((o) => !isDefaultOption(o)).slice(0, MAX_OPTIONS);
  if (product.options.filter((o) => !isDefaultOption(o)).length > MAX_OPTIONS) {
    warnings.push(`${label}: mehr als ${MAX_OPTIONS} Optionen, nur die ersten übernommen.`);
  }
  const optionNames = new Set(productOptions.map((o) => o.name));
  const rate = options.taxByType[product.productType] ?? options.defaultTaxRate;
  const variants = product.variants.nodes.slice(0, MAX_VARIANTS);
  const total = product.variantsCount?.count ?? variants.length;
  if (total > variants.length) {
    warnings.push(`${label}: ${total} Varianten, übernommen werden ${variants.length}.`);
  }

  const group: ImportGroup = {
    key: numericId(product.id),
    line: 0,
    slug: product.handle,
    title: product.title,
    description: htmlToText(product.descriptionHtml ?? ""),
    category: product.collections.nodes[0]?.title ?? (product.productType || null),
    active: product.status === "ACTIVE",
    options: productOptions.map((o) => ({
      name: o.name,
      values: o.optionValues.map((v) => v.name),
    })),
    variants: variants.map((v) => {
      const price = Math.round(Number.parseFloat(v.price) * 100);
      const gross = options.taxesIncluded ? price : Math.round((price * (100 + rate)) / 100);
      const barcode = v.barcode?.trim() || null;
      if (barcode && !isValidEan(barcode)) {
        warnings.push(`${label}: Barcode ${barcode} ist keine gültige EAN und wird weggelassen.`);
      }
      return {
        line: 0,
        sku: v.sku?.trim() || `SHOPIFY-${numericId(v.id)}`,
        ean: barcode && isValidEan(barcode) ? barcode : null,
        priceGross: Number.isFinite(gross) ? gross : null,
        taxRate: rate,
        optionValues: Object.fromEntries(
          v.selectedOptions.filter((s) => optionNames.has(s.name)).map((s) => [s.name, s.value]),
        ),
        // Shopify erlaubt negativen Bestand, wawisys nicht
        stock: v.inventoryQuantity === null ? null : Math.max(0, v.inventoryQuantity),
        minStock: null,
        weight: null,
      };
    }),
  };
  if (group.variants.some((v) => v.sku.startsWith("SHOPIFY-"))) {
    warnings.push(`${label}: Varianten ohne SKU bekommen eine SKU aus der Shopify-ID.`);
  }
  const images = product.media.nodes.flatMap((m) =>
    "image" in m && m.image ? [{ id: numericId(m.id), url: m.image.url, alt: m.alt ?? "" }] : [],
  );
  return { group, images, collection: product.collections.nodes[0] ?? null, warnings };
}

export function mapCustomer(customer: ShopifyCustomer): CustomerInput | null {
  const email = customer.defaultEmailAddress?.emailAddress?.trim().toLowerCase() || null;
  if (!email) return null;
  const a = customer.defaultAddress;
  const name = [a?.firstName ?? customer.firstName, a?.lastName ?? customer.lastName]
    .filter(Boolean)
    .join(" ");
  const address: Address | null =
    a?.address1 && a.zip && a.city
      ? {
          name: name || email,
          ...(a.company ? { company: a.company } : {}),
          street: a.address1,
          ...(a.address2 ? { street2: a.address2 } : {}),
          postalCode: a.zip,
          city: a.city,
          country: a.countryCodeV2 ?? "DE",
        }
      : null;
  return {
    email,
    firstName: customer.firstName ?? "",
    lastName: customer.lastName ?? "",
    company: a?.company ?? null,
    phone: customer.defaultPhoneNumber?.phoneNumber ?? null,
    billingAddress: address,
    shippingAddress: null,
    note: "Aus Shopify übernommen",
  };
}
