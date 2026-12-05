import type { CustomerInput } from "@wawisys/db";
import { isValidEan, MAX_OPTIONS, MAX_VARIANTS } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";
import { htmlToText, type MappedProduct } from "./shopify.js";

/*
 * Shopware 6 als Quelle (Sprint E2, ENTSCHEIDUNGEN.md, Punkt 25). Admin-API, nur lesend, über
 * eine Integration (Einstellungen → System → Integrationen: Zugangs-ID + Schlüssel), Token per
 * OAuth Client Credentials (10 Minuten, wird erneuert). Varianten sind eigene Artikel mit
 * parentId und erben leere Felder vom Hauptartikel.
 */

export interface ShopwareCredentials {
  clientId: string;
  clientSecret: string;
}

export class ShopwareError extends Error {}

type Fetch = typeof fetch;

/** Shopwares feste ID der Systemwährung (Defaults::CURRENCY) */
const SYSTEM_CURRENCY = "b7d2554b0ce847cd82f3ac9bd1c0dfca";
const PAGE_SIZE = 25;

interface Translated {
  name?: string | null;
  description?: string | null;
}

interface SeoUrl {
  seoPathInfo: string;
  isDeleted: boolean;
}

interface ProductMedia {
  id: string;
  position: number;
  media: { url: string; alt: string | null } | null;
}

export interface ShopwareProduct {
  id: string;
  parentId: string | null;
  productNumber: string;
  ean: string | null;
  name: string | null;
  description: string | null;
  translated?: Translated;
  active: boolean | null;
  stock: number | null;
  price: { currencyId: string; gross: number }[] | null;
  tax: { taxRate: number } | null;
  categories?: {
    name: string | null;
    translated?: Translated;
    level: number;
    seoUrls?: SeoUrl[];
  }[];
  media?: ProductMedia[];
  seoUrls?: SeoUrl[];
  options?: {
    name: string | null;
    translated?: Translated;
    group: { name: string | null; translated?: Translated; position?: number };
  }[];
  children?: ShopwareProduct[];
}

export interface ShopwareCustomer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  company: string | null;
  defaultBillingAddress: {
    company: string | null;
    street: string;
    additionalAddressLine1: string | null;
    zipcode: string | null;
    city: string;
    phoneNumber: string | null;
    country: { iso: string } | null;
  } | null;
}

export interface ShopwareInfo {
  name: string;
  currency: string;
  products: number;
}

export class ShopwareClient {
  private token: { value: string; expires: number } | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly credentials: ShopwareCredentials,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 30_000) return this.token.value;
    const res = await this.fetchImpl(`${this.baseUrl}/api/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401 || res.status === 400) {
      throw new ShopwareError("Shopware kennt diese Zugangs-ID oder diesen Schlüssel nicht.");
    }
    if (res.status === 404) {
      throw new ShopwareError("Unter dieser Adresse antwortet keine Shopware-6-API (/api).");
    }
    const body = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!res.ok || !body?.access_token) {
      throw new ShopwareError(`Shopware antwortet mit Fehler ${res.status}.`);
    }
    this.token = {
      value: body.access_token,
      expires: Date.now() + (body.expires_in ?? 600) * 1000,
    };
    return this.token.value;
  }

  async request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 401 || res.status === 403) {
      throw new ShopwareError(
        "Shopware verweigert den Zugriff – der Integration fehlen Leserechte (Artikel, Kategorien, Medien, Kunden).",
      );
    }
    const body = (await res.json().catch(() => null)) as
      T | { errors?: { detail?: string }[] } | null;
    if (!res.ok || body === null) {
      const detail =
        body && typeof body === "object" && "errors" in body ? body.errors?.[0]?.detail : undefined;
      throw new ShopwareError(
        `Shopware antwortet mit Fehler ${res.status}${detail ? `: ${detail}` : ""}.`,
      );
    }
    return body as T;
  }

  search<T>(entity: string, criteria: Record<string, unknown>) {
    return this.request<{ total: number; data: T[] }>(`search/${entity}`, {
      method: "POST",
      body: { "total-count-mode": 1, ...criteria },
    });
  }

  async info(): Promise<ShopwareInfo> {
    const [config, currency, products] = await Promise.all([
      this.request<Record<string, unknown>>(
        "_action/system-config?domain=core.basicInformation",
      ).catch(() => ({}) as Record<string, unknown>),
      this.search<{ isoCode: string }>("currency", { ids: [SYSTEM_CURRENCY], limit: 1 }),
      this.search<unknown>("product", {
        limit: 1,
        filter: [{ type: "equals", field: "parentId", value: null }],
      }),
    ]);
    const name = config["core.basicInformation.shopName"];
    return {
      name: typeof name === "string" && name ? name : new URL(this.baseUrl).hostname,
      currency: currency.data[0]?.isoCode ?? "EUR",
      products: products.total,
    };
  }

  /**
   * Theme-Konfiguration des Storefront-Verkaufskanals (Phase U, U2): Felder wie
   * „sw-color-brand-primary“ mit { value }. Nimmt das Theme, das einem Verkaufskanal zugeordnet
   * ist (sonst das erste aktive); null, wenn es keins gibt.
   */
  async themeConfiguration(): Promise<{ name: string; fields: Record<string, unknown> } | null> {
    const themes = await this.search<{
      id: string;
      name: string;
      salesChannels?: { id: string }[];
    }>("theme", {
      limit: 25,
      filter: [{ type: "equals", field: "active", value: true }],
      associations: { salesChannels: {} },
    });
    const theme =
      themes.data.find((t) => (t.salesChannels?.length ?? 0) > 0) ?? themes.data[0] ?? null;
    if (!theme) return null;
    const config = await this.request<{ fields?: Record<string, unknown> }>(
      `_action/theme/${encodeURIComponent(theme.id)}/configuration`,
    );
    return { name: theme.name, fields: config.fields ?? {} };
  }

  /** Hauptartikel seitenweise, mit Varianten, Bildern, Kategorien und SEO-Adressen */
  async *products(): AsyncGenerator<ShopwareProduct[]> {
    const seo = { filter: [{ type: "equals", field: "isDeleted", value: false }] };
    const media = { associations: { media: {} }, sort: [{ field: "position", order: "ASC" }] };
    for (let page = 1; ; page++) {
      const { data, total } = await this.search<ShopwareProduct>("product", {
        page,
        limit: PAGE_SIZE,
        filter: [{ type: "equals", field: "parentId", value: null }],
        sort: [{ field: "productNumber", order: "ASC" }],
        associations: {
          tax: {},
          media,
          seoUrls: seo,
          categories: { associations: { seoUrls: seo } },
          children: {
            limit: MAX_VARIANTS + 1,
            associations: { options: { associations: { group: {} } }, media, seoUrls: seo },
          },
        },
      });
      yield data;
      if (page * PAGE_SIZE >= total || data.length === 0) return;
    }
  }

  async *customers(): AsyncGenerator<ShopwareCustomer[]> {
    for (let page = 1; ; page++) {
      const { data, total } = await this.search<ShopwareCustomer>("customer", {
        page,
        limit: 100,
        associations: { defaultBillingAddress: { associations: { country: {} } } },
      });
      yield data;
      if (page * 100 >= total || data.length === 0) return;
    }
  }
}

// ---------------------------------------------------------------- Abbildung

const text = (
  raw: string | null | undefined,
  translated?: Translated,
  key: keyof Translated = "name",
) => (translated?.[key] ?? raw ?? "").trim();

const seoPaths = (urls: SeoUrl[] | undefined) =>
  (urls ?? [])
    .filter((u) => !u.isDeleted && u.seoPathInfo)
    .map((u) => `/${u.seoPathInfo.replace(/^\/+|\/+$/g, "")}`);

export function mapShopwareProduct(
  product: ShopwareProduct,
  defaultTaxRate: number,
): MappedProduct & { oldPaths: string[]; categoryOldPaths: string[] } {
  const warnings: string[] = [];
  const title = text(product.name, product.translated) || product.productNumber;
  const label = `„${title}“`;
  const grossOf = (p: ShopwareProduct) => {
    const entry = (p.price ?? product.price ?? []).find((e) => e.currencyId === SYSTEM_CURRENCY);
    return entry ? Math.round(entry.gross * 100) : null;
  };
  const rate = (p: ShopwareProduct) => p.tax?.taxRate ?? product.tax?.taxRate ?? defaultTaxRate;
  const ean = (raw: string | null | undefined) => {
    const value = raw?.trim() || null;
    if (value && !isValidEan(value)) {
      warnings.push(`${label}: ${value} ist keine gültige EAN und wird weggelassen.`);
      return null;
    }
    return value;
  };
  const images: MappedProduct["images"] = [];
  const addMedia = (list: ProductMedia[] | undefined, variantSku?: string) => {
    for (const m of [...(list ?? [])].sort((a, b) => a.position - b.position)) {
      if (!m.media?.url || images.some((i) => i.id === m.id)) continue;
      images.push({
        id: m.id,
        url: m.media.url,
        alt: m.media.alt ?? "",
        ...(variantSku ? { variantSku } : {}),
      });
    }
  };
  addMedia(product.media);

  const children = product.children ?? [];
  let options: ImportGroup["options"] = [];
  let variants: ImportGroup["variants"];
  if (children.length === 0) {
    variants = [
      {
        line: 0,
        sku: product.productNumber,
        ean: ean(product.ean),
        priceGross: grossOf(product),
        taxRate: rate(product),
        optionValues: {},
        stock: product.stock === null ? null : Math.max(0, product.stock),
        minStock: null,
        weight: null,
      },
    ];
  } else {
    // Optionen aus den Varianten einsammeln, in der Reihenfolge der Eigenschaftsgruppen
    const groups = new Map<string, { position: number; values: string[] }>();
    for (const child of children) {
      for (const o of child.options ?? []) {
        const group = text(o.group.name, o.group.translated);
        const value = text(o.name, o.translated);
        const entry = groups.get(group) ?? { position: o.group.position ?? 0, values: [] };
        if (!entry.values.includes(value)) entry.values.push(value);
        groups.set(group, entry);
      }
    }
    const ordered = [...groups.entries()].sort((a, b) => a[1].position - b[1].position);
    if (ordered.length > MAX_OPTIONS) {
      warnings.push(`${label}: mehr als ${MAX_OPTIONS} Eigenschaften, nur die ersten übernommen.`);
    }
    options = ordered.slice(0, MAX_OPTIONS).map(([name, g]) => ({ name, values: g.values }));
    const names = new Set(options.map((o) => o.name));
    if (children.length > MAX_VARIANTS) {
      warnings.push(`${label}: ${children.length} Varianten, übernommen werden ${MAX_VARIANTS}.`);
    }
    variants = children.slice(0, MAX_VARIANTS).map((child) => {
      addMedia(child.media, child.productNumber);
      return {
        line: 0,
        sku: child.productNumber,
        ean: ean(child.ean),
        priceGross: grossOf(child),
        taxRate: rate(child),
        optionValues: Object.fromEntries(
          (child.options ?? [])
            .map(
              (o) => [text(o.group.name, o.group.translated), text(o.name, o.translated)] as const,
            )
            .filter(([group]) => names.has(group)),
        ),
        stock: child.stock === null ? null : Math.max(0, child.stock),
        minStock: null,
        weight: null,
      };
    });
  }

  // Tiefste Kategorie ist die genaueste (Shopware hängt oft auch die Oberkategorien an)
  const category = [...(product.categories ?? [])].sort((a, b) => b.level - a.level)[0];
  const oldPaths = [
    ...seoPaths(product.seoUrls),
    ...children.flatMap((c) => seoPaths(c.seoUrls)),
    `/detail/${product.id}`,
    ...children.map((c) => `/detail/${c.id}`),
  ];
  return {
    group: {
      key: product.id,
      line: 0,
      slug: null,
      title,
      description: htmlToText(text(product.description, product.translated, "description")),
      category: category ? text(category.name, category.translated) || null : null,
      active: product.active !== false,
      options,
      variants,
    },
    images,
    collection: null,
    warnings,
    oldPaths: [...new Set(oldPaths)],
    categoryOldPaths: [...new Set(seoPaths(category?.seoUrls))],
  };
}

export function mapShopwareCustomer(customer: ShopwareCustomer): CustomerInput | null {
  const email = customer.email?.trim().toLowerCase() || null;
  if (!email) return null;
  const a = customer.defaultBillingAddress;
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ");
  return {
    email,
    firstName: customer.firstName ?? "",
    lastName: customer.lastName ?? "",
    company: customer.company || a?.company || null,
    phone: a?.phoneNumber || null,
    billingAddress:
      a?.street && a.zipcode && a.city
        ? {
            name: name || email,
            ...(a.company ? { company: a.company } : {}),
            street: a.street,
            ...(a.additionalAddressLine1 ? { street2: a.additionalAddressLine1 } : {}),
            postalCode: a.zipcode,
            city: a.city,
            country: a.country?.iso ?? "DE",
          }
        : null,
    shippingAddress: null,
    note: "Aus Shopware übernommen",
  };
}
