import type { CustomerInput } from "@wawisys/db";
import { isValidEan, TAX_RATES } from "@wawisys/db/catalog";
import { htmlToText, type MappedProduct } from "./shopify.js";

/*
 * Billbee als Quelle. REST-API https://api.billbee.io/api/v1, jede Anfrage mit dem
 * Entwicklerschlüssel von wawisys (X-Billbee-Api-Key, von Billbee je Anwendung vergeben) und
 * Basic-Auth aus Billbee-Benutzername und API-Passwort des Händlers. Limit: 2 Anfragen je
 * Sekunde und Endpunkt, darüber 429 mit Retry-After. Billbee kennt keine Varianten – jeder
 * Artikel ist eine SKU. Bilder verweisen meist auf die angebundenen Shops.
 */

export interface BillbeeCredentials {
  username: string;
  apiPassword: string;
}

export class BillbeeError extends Error {}

type Fetch = typeof fetch;

export const BILLBEE_API_URL = "https://api.billbee.io/api/v1";
const PAGE_SIZE = 250;
/** 2 Anfragen je Sekunde und Endpunkt */
const MIN_INTERVAL_MS = 550;

interface Envelope<T> {
  Paging?: { Page: number; TotalPages: number; TotalRows: number; PageSize: number };
  ErrorMessage?: string | null;
  Data: T;
}

type Multilang = { Text: string | null; LanguageCode: string | null }[] | null;

export interface BillbeeProduct {
  Id: number;
  SKU: string | null;
  EAN: string | null;
  Title: Multilang;
  Description: Multilang;
  ShortDescription: Multilang;
  Price: number | null;
  VatIndex: number | null;
  Vat1Rate: number | null;
  Vat2Rate: number | null;
  StockCurrent: number | null;
  Images:
    { Id: number; Url: string | null; Position: number | null; IsDefault: boolean | null }[] | null;
  Category1: { Id: number; Name: string | null } | null;
  /** 1 = Artikel, 2 = Stückliste (Bundle) */
  Type: number | null;
  IsDeactivated: boolean | null;
  /** Inhalt einer Stückliste: Billbee-Artikel-ID und Menge */
  BillOfMaterial?:
    { ArticleId: number | null; Amount: number | null; SKU?: string | null }[] | null;
}

export interface BillbeeCustomer {
  Id: number;
  Number: number | null;
  Name: string | null;
  Email: string | null;
  Tel1: string | null;
  ArchivedAt?: string | null;
}

export interface BillbeeAddress {
  Id: number;
  CustomerId: number;
  AddressType: number | null;
  Company: string | null;
  FirstName: string | null;
  LastName: string | null;
  Street: string | null;
  Housenumber: string | null;
  AddressAddition: string | null;
  Zip: string | null;
  City: string | null;
  CountryCode: string | null;
  Tel1: string | null;
  ArchivedAt?: string | null;
}

export class BillbeeClient {
  private last = new Map<string, number>();

  constructor(
    private readonly apiKey: string,
    private readonly credentials: BillbeeCredentials,
    private readonly fetchImpl: Fetch = fetch,
    private readonly baseUrl = BILLBEE_API_URL,
    private readonly sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
    private readonly now = () => Date.now(),
  ) {}

  async request<T>(
    path: string,
    query: Record<string, string | number> = {},
  ): Promise<Envelope<T>> {
    const url = new URL(`${this.baseUrl}/${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    const auth = Buffer.from(
      `${this.credentials.username}:${this.credentials.apiPassword}`,
    ).toString("base64");
    for (let attempt = 0; ; attempt++) {
      const previous = this.last.get(path);
      const wait = previous === undefined ? 0 : previous + MIN_INTERVAL_MS - this.now();
      if (wait > 0) await this.sleep(wait);
      this.last.set(path, this.now());
      const res = await this.fetchImpl(url, {
        headers: {
          "X-Billbee-Api-Key": this.apiKey,
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status === 429 && attempt < 5) {
        const retry = Number(res.headers.get("retry-after") ?? "") || 1;
        await this.sleep(Math.min(retry, 60) * 1000);
        continue;
      }
      if (res.status === 401) {
        throw new BillbeeError(
          "Billbee kennt diesen Benutzer oder dieses API-Passwort nicht – ist die API im Billbee-Konto eingeschaltet?",
        );
      }
      if (res.status === 403) {
        throw new BillbeeError("Billbee verweigert den Zugriff auf die API für dieses Konto.");
      }
      const body = (await res.json().catch(() => null)) as Envelope<T> | null;
      if (!res.ok || !body) {
        throw new BillbeeError(
          `Billbee antwortet mit Fehler ${res.status}${body?.ErrorMessage ? `: ${body.ErrorMessage}` : ""}.`,
        );
      }
      return body;
    }
  }

  private async *pages<T>(path: string) {
    for (let page = 1; ; page++) {
      const body = await this.request<T[]>(path, { page, pageSize: PAGE_SIZE });
      yield body.Data ?? [];
      if (!body.Paging || page >= body.Paging.TotalPages || (body.Data ?? []).length === 0) return;
    }
  }

  async info(): Promise<{ products: number }> {
    const body = await this.request<BillbeeProduct[]>("products", { page: 1, pageSize: 1 });
    return { products: body.Paging?.TotalRows ?? 0 };
  }

  products(): AsyncGenerator<BillbeeProduct[]> {
    return this.pages<BillbeeProduct>("products");
  }

  /** Alle Adressen auf einmal (statt einer Anfrage je Kunde), je Kunde gesammelt */
  async addresses(): Promise<Map<number, BillbeeAddress[]>> {
    const result = new Map<number, BillbeeAddress[]>();
    for await (const page of this.pages<BillbeeAddress>("customer-addresses")) {
      for (const a of page) {
        if (a.ArchivedAt) continue;
        result.set(a.CustomerId, [...(result.get(a.CustomerId) ?? []), a]);
      }
    }
    return result;
  }

  customers(): AsyncGenerator<BillbeeCustomer[]> {
    return this.pages<BillbeeCustomer>("customers");
  }
}

// ---------------------------------------------------------------- Abbildung

function pick(texts: Multilang): string {
  const list = (texts ?? []).filter((t) => t.Text?.trim());
  const de = list.find((t) => t.LanguageCode?.toLowerCase().startsWith("de"));
  return (de ?? list[0])?.Text?.trim() ?? "";
}

export function mapBillbeeProduct(
  product: BillbeeProduct,
  defaultTaxRate: number,
): (MappedProduct & { oldPaths: string[]; categoryOldPaths: string[] }) | null {
  const warnings: string[] = [];
  // Stückliste (Bundle) → Set (J): Inhalt sind andere Billbee-Artikel, Bestand kommt von dort
  const isSet = product.Type === 2;
  const setComponents = isSet
    ? (product.BillOfMaterial ?? []).flatMap((b) =>
        b.ArticleId !== null && (b.Amount ?? 0) > 0
          ? [{ ref: String(b.ArticleId), quantity: Math.max(1, Math.round(b.Amount!)) }]
          : [],
      )
    : [];
  const sku = product.SKU?.trim() || `BB-${product.Id}`;
  const title = pick(product.Title) || sku;
  const label = `„${title}“`;
  let taxRate = defaultTaxRate;
  const rate =
    product.VatIndex === 1 ? product.Vat1Rate : product.VatIndex === 2 ? product.Vat2Rate : null;
  if (rate !== null && rate !== undefined) {
    if ((TAX_RATES as readonly number[]).includes(rate)) taxRate = rate;
    else
      warnings.push(
        `${label}: Steuersatz ${rate} % gibt es hier nicht, ${defaultTaxRate} % gesetzt.`,
      );
  }
  let ean = product.EAN?.trim() || null;
  if (ean && !isValidEan(ean)) {
    warnings.push(`${label}: ${ean} ist keine gültige EAN und wird weggelassen.`);
    ean = null;
  }
  if (!product.SKU?.trim()) warnings.push(`${label}: keine SKU in Billbee, ${sku} vergeben.`);
  const priceGross = product.Price === null ? null : Math.round(product.Price * 100);
  if (priceGross === null) warnings.push(`${label}: kein Preis.`);
  if (isSet && setComponents.length === 0)
    warnings.push(`${label}: Stückliste ohne Inhalt – als leeres Set übernommen.`);
  const images = [...(product.Images ?? [])]
    .filter((i) => i.Url)
    .sort(
      (a, b) =>
        Number(b.IsDefault ?? false) - Number(a.IsDefault ?? false) ||
        (a.Position ?? 0) - (b.Position ?? 0),
    )
    .map((i) => ({ id: String(i.Id), url: i.Url!, alt: "" }));
  return {
    group: {
      key: String(product.Id),
      line: 0,
      slug: null,
      title,
      description: htmlToText(pick(product.Description) || pick(product.ShortDescription)),
      category: product.Category1?.Name?.trim() || null,
      active: product.IsDeactivated !== true,
      options: [],
      variants: [
        {
          line: 0,
          sku,
          ean,
          priceGross,
          taxRate,
          optionValues: {},
          stock: isSet ? null : Math.max(0, Math.floor(product.StockCurrent ?? 0)),
          minStock: null,
          weight: null,
        },
      ],
    },
    images,
    collection: null,
    warnings,
    oldPaths: [],
    categoryOldPaths: [],
    variantRefs: { [String(product.Id)]: sku },
    ...(isSet ? { setComponents } : {}),
  };
}

export function mapBillbeeCustomer(
  customer: BillbeeCustomer,
  addresses: BillbeeAddress[],
): CustomerInput | null {
  if (customer.ArchivedAt) return null;
  const email = customer.Email?.trim().toLowerCase() || null;
  if (!email) return null;
  const billing = addresses.find((a) => a.AddressType === 1) ?? addresses[0];
  const shipping = addresses.find((a) => a.AddressType === 2);
  const toAddress = (a: BillbeeAddress | undefined) => {
    if (!a?.Street || !a.Zip || !a.City) return null;
    const name =
      [a.FirstName, a.LastName].filter(Boolean).join(" ") || a.Company || customer.Name || email;
    return {
      name,
      ...(a.Company && a.Company !== name ? { company: a.Company } : {}),
      street: [a.Street, a.Housenumber].filter(Boolean).join(" "),
      ...(a.AddressAddition ? { street2: a.AddressAddition } : {}),
      postalCode: a.Zip,
      city: a.City,
      country: a.CountryCode?.toUpperCase() || "DE",
    };
  };
  const [first, ...rest] = (customer.Name ?? "").trim().split(/\s+/);
  const billingAddress = toAddress(billing);
  const shippingAddress = shipping && shipping.Id !== billing?.Id ? toAddress(shipping) : null;
  return {
    email,
    firstName: billing?.FirstName ?? first ?? "",
    lastName: billing?.LastName ?? rest.join(" "),
    company: billing?.Company || null,
    phone: customer.Tel1 || billing?.Tel1 || null,
    billingAddress,
    shippingAddress,
    note: `Aus Billbee übernommen${customer.Number ? ` (Kundennummer ${customer.Number})` : ""}`,
  };
}
