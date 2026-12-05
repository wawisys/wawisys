import type { CustomerInput } from "@wawisys/db";
import { isValidEan, MAX_OPTIONS, MAX_VARIANTS } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";
import { htmlToText, type MappedProduct } from "./shopify.js";

/*
 * WooCommerce als Quelle (Sprint E2, ENTSCHEIDUNGEN.md, Punkt 24). REST-API v3, nur lesend,
 * Schlüssel „Lesen“ aus WooCommerce → Einstellungen → Erweitert → REST-API (ck_…/cs_…).
 * Die Shop-Adresse gibt der Händler an – der Aufrufer prüft sie vorher gegen interne Ziele.
 */

export interface WooCredentials {
  consumerKey: string;
  consumerSecret: string;
}

export class WooError extends Error {}

type Fetch = typeof fetch;

/** „nordfaden.example“, „https://www.nordfaden.example/shop/“ → „https://www.nordfaden.example“ (nur https) */
export function normalizeWooUrl(input: string): string | null {
  const raw = input.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export interface WooProduct {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  type: "simple" | "variable" | "grouped" | "external" | string;
  status: "publish" | "draft" | "pending" | "private" | string;
  description: string;
  short_description: string;
  sku: string;
  price: string;
  tax_class: string;
  manage_stock: boolean;
  stock_quantity: number | null;
  stock_status: string;
  global_unique_id?: string;
  categories: { id: number; name: string; slug: string }[];
  images: { id: number; src: string; alt: string }[];
  attributes: { name: string; variation: boolean; options: string[] }[];
}

export interface WooVariation {
  id: number;
  sku: string;
  price: string;
  status: string;
  tax_class: string;
  manage_stock: boolean | "parent";
  stock_quantity: number | null;
  global_unique_id?: string;
  attributes: { name: string; option: string }[];
  image: { id: number; src: string; alt: string } | null;
}

export interface WooCustomer {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  billing: {
    company: string;
    address_1: string;
    address_2: string;
    postcode: string;
    city: string;
    country: string;
    phone: string;
  };
}

export interface WooInfo {
  name: string;
  currency: string;
  pricesIncludeTax: boolean;
  products: number;
  /** Steuerklasse → Satz aus den Steuer-Einstellungen (für Deutschland) */
  taxClasses: Record<string, number>;
}

export class WooClient {
  constructor(
    private readonly baseUrl: string,
    private readonly credentials: WooCredentials,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  /** GET auf /wp-json/wc/v3/… – erst mit Basic-Auth, sonst (manche Hoster entfernen den
   * Header) mit Schlüssel in der Adresse; beides nur über https. */
  async get<T>(
    path: string,
    params: Record<string, string> = {},
  ): Promise<{ data: T; totalPages: number; total: number }> {
    const url = new URL(`${this.baseUrl}/wp-json/wc/v3/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const basic = Buffer.from(
      `${this.credentials.consumerKey}:${this.credentials.consumerSecret}`,
    ).toString("base64");
    let res = await this.fetchImpl(url, {
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) {
      url.searchParams.set("consumer_key", this.credentials.consumerKey);
      url.searchParams.set("consumer_secret", this.credentials.consumerSecret);
      res = await this.fetchImpl(url, {
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    }
    if (res.status === 401 || res.status === 403) {
      throw new WooError(
        "WooCommerce lehnt den Schlüssel ab – Consumer Key/Secret und Leserechte prüfen.",
      );
    }
    if (res.status === 404) {
      throw new WooError("Unter dieser Adresse antwortet keine WooCommerce-API (/wp-json/wc/v3).");
    }
    const body = (await res.json().catch(() => null)) as T | { message?: string } | null;
    if (!res.ok || body === null) {
      const message =
        body && typeof body === "object" && "message" in body ? body.message : undefined;
      throw new WooError(
        `WooCommerce antwortet mit Fehler ${res.status}${message ? `: ${message}` : ""}.`,
      );
    }
    return {
      data: body as T,
      totalPages: Number(res.headers.get("x-wp-totalpages") ?? 1),
      total: Number(res.headers.get("x-wp-total") ?? 0),
    };
  }

  private async *pages<T>(path: string, params: Record<string, string> = {}): AsyncGenerator<T[]> {
    for (let page = 1; ; page++) {
      const { data, totalPages } = await this.get<T[]>(path, {
        ...params,
        per_page: "100",
        page: String(page),
      });
      yield data;
      if (page >= totalPages || data.length === 0) return;
    }
  }

  async info(): Promise<WooInfo> {
    const [currency, includeTax, products, taxes, site] = await Promise.all([
      this.get<{ code: string }>("data/currencies/current"),
      this.get<{ value: string }>("settings/tax/woocommerce_prices_include_tax"),
      this.get<unknown[]>("products", { per_page: "1", status: "any" }),
      this.get<{ country: string; rate: string; class: string }[]>("taxes", { per_page: "100" }),
      // Name des Shops: nicht in der WooCommerce-API, aber in der WordPress-API
      this.fetchImpl(`${this.baseUrl}/wp-json/`, {
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      })
        .then((r) => r.json() as Promise<{ name?: string }>)
        .catch(() => ({ name: undefined })),
    ]);
    const taxClasses: Record<string, number> = {};
    for (const t of taxes.data) {
      if (t.country !== "DE" && t.country !== "") continue;
      const cls = t.class || "standard";
      taxClasses[cls] ??= Math.round(Number.parseFloat(t.rate));
    }
    return {
      name: site.name || new URL(this.baseUrl).hostname,
      currency: currency.data.code,
      pricesIncludeTax: includeTax.data.value === "yes",
      products: products.total,
      taxClasses,
    };
  }

  products(): AsyncGenerator<WooProduct[]> {
    return this.pages<WooProduct>("products", { status: "any" });
  }

  async variations(productId: number): Promise<WooVariation[]> {
    const all: WooVariation[] = [];
    for await (const page of this.pages<WooVariation>(`products/${productId}/variations`))
      all.push(...page);
    return all;
  }

  customers(): AsyncGenerator<WooCustomer[]> {
    return this.pages<WooCustomer>("customers", { role: "all" });
  }
}

// ---------------------------------------------------------------- Abbildung

export interface WooMapOptions {
  defaultTaxRate: number;
  /** Steuerklasse → Satz (aus den Einstellungen, vom Händler änderbar) */
  taxByType: Record<string, number>;
  pricesIncludeTax: boolean;
}

/** Pfad einer WordPress-Adresse ohne Domain: „https://x.de/produkt/salz/“ → „/produkt/salz“ */
export function permalinkPath(permalink: string): string | null {
  try {
    return new URL(permalink).pathname.replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

export function mapWooProduct(
  product: WooProduct,
  variations: WooVariation[],
  options: WooMapOptions,
): MappedProduct & { oldPaths: string[]; categorySlug: string | null } {
  const warnings: string[] = [];
  const label = `„${product.name}“`;
  const rateFor = (cls: string) => options.taxByType[cls || "standard"] ?? options.defaultTaxRate;
  const gross = (price: string, rate: number) => {
    const cents = Math.round(Number.parseFloat(price) * 100);
    if (!Number.isFinite(cents)) return null;
    return options.pricesIncludeTax ? cents : Math.round((cents * (100 + rate)) / 100);
  };
  const stock = (managed: boolean | "parent", quantity: number | null, parent: WooProduct) => {
    const isManaged = managed === "parent" ? parent.manage_stock : managed;
    const qty = managed === "parent" ? parent.stock_quantity : quantity;
    return isManaged && qty !== null ? Math.max(0, qty) : null;
  };
  const ean = (raw: string | undefined) => {
    const value = raw?.trim() || null;
    if (value && !isValidEan(value)) {
      warnings.push(`${label}: ${value} ist keine gültige EAN und wird weggelassen.`);
      return null;
    }
    return value;
  };

  const variantOptions = product.attributes.filter((a) => a.variation).slice(0, MAX_OPTIONS);
  if (product.attributes.filter((a) => a.variation).length > MAX_OPTIONS) {
    warnings.push(
      `${label}: mehr als ${MAX_OPTIONS} Varianten-Merkmale, nur die ersten übernommen.`,
    );
  }
  const optionNames = new Set(variantOptions.map((a) => a.name));
  const images: MappedProduct["images"] = product.images.map((i) => ({
    id: String(i.id),
    url: i.src,
    alt: i.alt,
  }));

  let variants: ImportGroup["variants"];
  if (product.type === "variable") {
    const usable = variations.filter((v) => {
      const any = v.attributes.some((a) => optionNames.has(a.name) && a.option === "");
      if (any)
        warnings.push(
          `${label}: Variante ${v.sku || v.id} gilt für „beliebige“ Werte und wird übersprungen.`,
        );
      return !any;
    });
    variants = usable.slice(0, MAX_VARIANTS).map((v) => {
      const sku = v.sku?.trim() || `WOO-${v.id}`;
      if (v.image && !images.some((i) => i.id === String(v.image!.id))) {
        images.push({
          id: String(v.image.id),
          url: v.image.src,
          alt: v.image.alt,
          variantSku: sku,
        });
      }
      const rate = rateFor(v.tax_class === "parent" ? product.tax_class : v.tax_class);
      return {
        line: 0,
        sku,
        ean: ean(v.global_unique_id),
        priceGross: gross(v.price, rate),
        taxRate: rate,
        optionValues: Object.fromEntries(
          v.attributes.filter((a) => optionNames.has(a.name)).map((a) => [a.name, a.option]),
        ),
        stock: stock(v.manage_stock, v.stock_quantity, product),
        minStock: null,
        weight: null,
      };
    });
    if (usable.length > MAX_VARIANTS) {
      warnings.push(`${label}: ${usable.length} Varianten, übernommen werden ${MAX_VARIANTS}.`);
    }
  } else {
    const rate = rateFor(product.tax_class);
    variants = [
      {
        line: 0,
        sku: product.sku?.trim() || `WOO-${product.id}`,
        ean: ean(product.global_unique_id),
        priceGross: gross(product.price, rate),
        taxRate: rate,
        optionValues: {},
        stock: stock(product.manage_stock, product.stock_quantity, product),
        minStock: null,
        weight: null,
      },
    ];
  }
  if (variants.some((v) => v.sku.startsWith("WOO-"))) {
    warnings.push(`${label}: Varianten ohne Artikelnummer bekommen eine aus der WooCommerce-ID.`);
  }
  if (variants.some((v) => v.stock === null)) {
    warnings.push(
      `${label}: Bestand wird in WooCommerce nicht geführt – bitte unter Lager eintragen.`,
    );
  }

  const description = htmlToText(product.description || product.short_description || "");
  const category = product.categories.find(
    (c) => c.slug !== "uncategorized" && c.slug !== "unkategorisiert",
  );
  const oldPath = permalinkPath(product.permalink);
  return {
    group: {
      key: String(product.id),
      line: 0,
      slug: product.slug,
      title: product.name,
      description,
      category: category?.name ?? null,
      active: product.status === "publish",
      options: variantOptions.map((a) => ({ name: a.name, values: a.options })),
      variants,
    },
    images,
    collection: category ? { handle: category.slug, title: category.name } : null,
    warnings,
    oldPaths: oldPath ? [oldPath] : [],
    categorySlug: category?.slug ?? null,
  };
}

export function mapWooCustomer(customer: WooCustomer): CustomerInput | null {
  const email = customer.email?.trim().toLowerCase() || null;
  if (!email) return null;
  const b = customer.billing;
  const name = [customer.first_name, customer.last_name].filter(Boolean).join(" ");
  return {
    email,
    firstName: customer.first_name ?? "",
    lastName: customer.last_name ?? "",
    company: b?.company || null,
    phone: b?.phone || null,
    billingAddress:
      b?.address_1 && b.postcode && b.city
        ? {
            name: name || email,
            ...(b.company ? { company: b.company } : {}),
            street: b.address_1,
            ...(b.address_2 ? { street2: b.address_2 } : {}),
            postalCode: b.postcode,
            city: b.city,
            country: b.country || "DE",
          }
        : null,
    shippingAddress: null,
    note: "Aus WooCommerce übernommen",
  };
}
