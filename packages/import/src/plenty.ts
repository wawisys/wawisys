import type { CustomerInput } from "@wawisys/db";
import { isValidEan, MAX_OPTIONS, MAX_VARIANTS, TAX_RATES } from "@wawisys/db/catalog";
import type { ImportGroup } from "./build.js";
import { htmlToText, type MappedProduct } from "./shopify.js";

/*
 * plentyONE (plentymarkets) als Quelle. REST-API unter <Systemadresse>/rest, Anmeldung mit
 * einem Backend-Benutzer (POST /rest/login → Bearer-Token). REST gibt es erst ab Vertrag
 * „Expand“. Preise sind in plentyONE immer brutto. Je Artikel gibt es eine Hauptvariation und
 * ggf. weitere mit Attributen. Texte liegen an der Hauptvariation. Limit: 200 Lesezugriffe je
 * Minute – der Client wartet, wenn plentyONE das Kontingent knapp meldet.
 */

export interface PlentyCredentials {
  username: string;
  password: string;
}

export class PlentyError extends Error {}

type Fetch = typeof fetch;

const ITEMS_PER_PAGE = 50;
const LANG = "de";
/** Kontakttyp „Kunde“ (2 = Interessent, 4 = Lieferant …) */
const CUSTOMER_TYPE = 1;
const VARIATION_WITH = [
  "variationBundles",
  "variationSalesPrices",
  "variationBarcodes",
  "variationAttributeValues",
  "variationDefaultCategory",
  "variationCategories",
  "images",
].join(",");

interface Page<T> {
  page: number;
  totalsCount: number;
  isLastPage: boolean;
  entries: T[];
}

export interface PlentyImage {
  id: number;
  position?: number;
  url?: string;
}

export interface PlentyVariation {
  id: number;
  itemId: number;
  isMain: boolean;
  isActive: boolean;
  number: string;
  vatId?: number;
  /** „bundle“ = Set (Phase J); „bundle_item“ = steckt in einem Bundle, ist aber normale Ware */
  bundleType?: string | null;
  /** Inhalt eines Bundles: Bestandteil-Variation und Menge */
  variationBundles?: { componentVariationId: number; componentQuantity: number | string }[];
  variationSalesPrices?: { salesPriceId: number; price: number | string }[];
  variationBarcodes?: { barcodeId: number; code: string }[];
  variationAttributeValues?: { attributeId: number; valueId: number }[];
  variationDefaultCategory?: { branchId: number }[];
  variationCategories?: { categoryId: number; position?: number }[];
  images?: PlentyImage[];
}

export interface PlentyItem {
  id: number;
  mainVariationId?: number;
  itemImages?: PlentyImage[];
}

export interface PlentyText {
  lang: string;
  name?: string;
  description?: string;
  previewDescription?: string;
  urlPath?: string;
}

export interface PlentyContact {
  id: number;
  number?: string;
  typeId?: number;
  email?: string;
  firstName?: string;
  lastName?: string;
  privatePhone?: string;
  privateMobile?: string;
  addresses?: {
    id: number;
    name1?: string;
    name2?: string;
    name3?: string;
    address1?: string;
    address2?: string;
    address3?: string;
    postalCode?: string;
    town?: string;
    countryId?: number;
    phone?: string;
    pivot?: { typeId?: number; isPrimary?: number | boolean };
  }[];
}

export interface PlentyInfo {
  name: string;
  products: number;
}

/** Einmal vorab geladen: Steuersätze, Standardpreis, Attribute, Kategorien, Länder, Bestand */
export interface PlentyContext {
  vat: Map<number, number>;
  /** ID des Standard-Verkaufspreises (Typ „default“, kleinste Mindestmenge) */
  salesPriceId: number | null;
  attributes: Map<number, { name: string; position: number }>;
  values: Map<number, string>;
  categories: Map<number, { name: string; path: string }>;
  stock: Map<number, number>;
}

export interface PlentyArticle {
  item: PlentyItem;
  variations: PlentyVariation[];
  text: PlentyText | null;
}

/** Systemadresse ohne /rest und ohne Pfad, nur https */
export function normalizePlentyUrl(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export class PlentyClient {
  private token: { value: string; expires: number } | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly credentials: PlentyCredentials,
    private readonly fetchImpl: Fetch = fetch,
    private readonly sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async login(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const res = await this.fetchImpl(`${this.baseUrl}/rest/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(this.credentials),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401 || res.status === 403 || res.status === 422) {
      throw new PlentyError("plentyONE kennt diesen Benutzer oder dieses Passwort nicht.");
    }
    if (res.status === 404) {
      throw new PlentyError(
        "Unter dieser Adresse antwortet keine plentyONE-REST-API (/rest). REST gibt es erst ab Vertrag „Expand“.",
      );
    }
    const body = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!res.ok || !body?.access_token) {
      throw new PlentyError(`plentyONE antwortet bei der Anmeldung mit Fehler ${res.status}.`);
    }
    this.token = {
      value: body.access_token,
      expires: Date.now() + Math.min(body.expires_in ?? 3600, 86_400) * 1000,
    };
    return this.token.value;
  }

  async request<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}/rest/${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(url, {
        headers: { Authorization: `Bearer ${await this.login()}`, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status === 429 && attempt < 5) {
        const wait = Number(res.headers.get("retry-after") ?? "") || 10 * (attempt + 1);
        await this.sleep(Math.min(wait, 120) * 1000);
        continue;
      }
      if (res.status === 401 && attempt === 0) {
        this.token = null;
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        throw new PlentyError(
          "plentyONE verweigert den Zugriff – dem Benutzer fehlen REST-Rechte (Artikel, Kategorien, Lager, Kontakte, Einstellungen; fürs Archiv auch Aufträge und Dokumente).",
        );
      }
      const body = (await res.json().catch(() => null)) as
        T | { error?: { message?: string } } | null;
      if (!res.ok || body === null) {
        const detail =
          body && typeof body === "object" && "error" in body ? body.error?.message : undefined;
        throw new PlentyError(
          `plentyONE antwortet mit Fehler ${res.status}${detail ? `: ${detail}` : ""}.`,
        );
      }
      await this.respectLimit(res.headers);
      return body as T;
    }
  }

  /** Datei (z. B. Rechnungs-PDF) als Bytes; null, wenn plentyONE keine hat (404) */
  async download(path: string): Promise<Uint8Array | null> {
    const url = new URL(`${this.baseUrl}/rest/${path}`);
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(url, {
        headers: { Authorization: `Bearer ${await this.login()}`, Accept: "application/pdf, */*" },
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status === 429 && attempt < 5) {
        const wait = Number(res.headers.get("retry-after") ?? "") || 10 * (attempt + 1);
        await this.sleep(Math.min(wait, 120) * 1000);
        continue;
      }
      if (res.status === 401 && attempt === 0) {
        this.token = null;
        continue;
      }
      if (res.status === 404 || res.status === 204) return null;
      if (!res.ok)
        throw new PlentyError(`plentyONE antwortet beim Download mit Fehler ${res.status}.`);
      await this.respectLimit(res.headers);
      return new Uint8Array(await res.arrayBuffer());
    }
  }

  /** Kurz vor dem Limit (Minute bzw. Route) bis zum Zurücksetzen warten */
  private async respectLimit(headers: Headers) {
    for (const scope of ["X-Plenty-Global-Short-Period", "X-Plenty-Route"]) {
      const left = Number(headers.get(`${scope}-Calls-Left`) ?? "");
      if (Number.isFinite(left) && headers.has(`${scope}-Calls-Left`) && left <= 2) {
        const decay = Number(headers.get(`${scope}-Decay`) ?? "") || 10;
        await this.sleep(Math.min(decay, 60) * 1000);
      }
    }
  }

  async *pages<T>(path: string, query: Record<string, string | number> = {}) {
    for (let page = 1; ; page++) {
      const body = await this.request<Page<T>>(path, {
        ...query,
        page,
        itemsPerPage: ITEMS_PER_PAGE,
      });
      yield body.entries;
      if (body.isLastPage || body.entries.length === 0) return;
    }
  }

  private async all<T>(path: string, query: Record<string, string | number> = {}) {
    const items: T[] = [];
    for await (const page of this.pages<T>(path, query)) items.push(...page);
    return items;
  }

  async info(): Promise<PlentyInfo> {
    const items = await this.request<Page<unknown>>("items", { itemsPerPage: 1 });
    const stores = await this.request<{ name?: string }[]>("webstores").catch(() => []);
    const name = Array.isArray(stores) ? stores.find((s) => s.name)?.name : undefined;
    return { name: name || new URL(this.baseUrl).hostname, products: items.totalsCount };
  }

  async context(): Promise<PlentyContext> {
    const vatInfo = await this.request<{ vatRates?: { id: number; vatRate: number }[] }>(
      "vat/standard",
    ).catch(() => ({ vatRates: [] }));
    const prices = await this.all<{ id: number; type: string; minimumOrderQuantity?: number }>(
      "items/sales_prices",
    );
    const standard = prices
      .filter((p) => p.type === "default")
      .sort((a, b) => (a.minimumOrderQuantity ?? 0) - (b.minimumOrderQuantity ?? 0))[0];
    const attributes = await this.all<{
      id: number;
      backendName: string;
      position?: number;
      names?: { lang: string; name: string }[];
    }>("items/attributes", { with: "names" });
    const values = new Map<number, string>();
    for (const attribute of attributes) {
      for (const value of await this.all<{
        id: number;
        backendName: string;
        valueNames?: { lang: string; name: string }[];
        names?: { lang: string; name: string }[];
      }>(`items/attributes/${attribute.id}/values`, { with: "names" })) {
        const names = value.names ?? value.valueNames ?? [];
        values.set(value.id, names.find((n) => n.lang === LANG)?.name || value.backendName);
      }
    }
    const categories = await this.all<{
      id: number;
      parentCategoryId: number | null;
      details?: { lang: string; name: string; nameUrl?: string }[];
    }>("categories", { type: "item", with: "details", lang: LANG });
    const byId = new Map(categories.map((c) => [c.id, c]));
    const detail = (id: number) =>
      byId.get(id)?.details?.find((d) => d.lang === LANG) ?? byId.get(id)?.details?.[0];
    const pathOf = (id: number): string => {
      const parts: string[] = [];
      for (let c = byId.get(id), guard = 0; c && guard < 10; guard++) {
        parts.unshift(detail(c.id)?.nameUrl ?? "");
        c = c.parentCategoryId ? byId.get(c.parentCategoryId) : undefined;
      }
      return parts.every(Boolean) ? `/${parts.join("/")}` : "";
    };
    const stock = new Map<number, number>();
    for await (const page of this.pages<{ variationId: number; stockNet: number }>(
      "stockmanagement/stock",
    )) {
      for (const row of page) {
        stock.set(row.variationId, (stock.get(row.variationId) ?? 0) + Number(row.stockNet ?? 0));
      }
    }
    return {
      vat: new Map((vatInfo.vatRates ?? []).map((v) => [v.id, v.vatRate])),
      salesPriceId: standard?.id ?? null,
      attributes: new Map(
        attributes.map((a) => [
          a.id,
          {
            name: a.names?.find((n) => n.lang === LANG)?.name || a.backendName,
            position: a.position ?? 0,
          },
        ]),
      ),
      values,
      categories: new Map(
        categories.map((c) => [c.id, { name: detail(c.id)?.name ?? "", path: pathOf(c.id) }]),
      ),
      stock,
    };
  }

  async countries(): Promise<Map<number, string>> {
    const list = await this.request<{ id: number; isoCode2: string }[]>(
      "orders/shipping/countries",
    ).catch(() => []);
    return new Map((Array.isArray(list) ? list : []).map((c) => [c.id, c.isoCode2]));
  }

  /** Artikel seitenweise, je Artikel mit Variationen und deutschem Text der Hauptvariation */
  async *articles(): AsyncGenerator<PlentyArticle[]> {
    for await (const items of this.pages<PlentyItem>("items", { with: "itemImages", lang: LANG })) {
      const page: PlentyArticle[] = [];
      for (const item of items) {
        const variations = await this.all<PlentyVariation>(`items/${item.id}/variations`, {
          with: VARIATION_WITH,
          lang: LANG,
        });
        const main = variations.find((v) => v.isMain) ?? variations[0];
        let text: PlentyText | null = null;
        if (main) {
          const texts = await this.request<PlentyText[]>(
            `items/${item.id}/variations/${main.id}/descriptions`,
          ).catch(() => []);
          text = (Array.isArray(texts) ? texts : []).find((t) => t.lang === LANG) ?? null;
        }
        page.push({ item, variations, text });
      }
      yield page;
    }
  }

  customers(): AsyncGenerator<PlentyContact[]> {
    return this.pages<PlentyContact>("accounts/contacts", {
      with: "addresses",
      typeId: CUSTOMER_TYPE,
    });
  }
}

// ---------------------------------------------------------------- Abbildung

export function mapPlentyProduct(
  { item, variations, text }: PlentyArticle,
  context: PlentyContext,
  defaultTaxRate: number,
): (MappedProduct & { oldPaths: string[]; categoryOldPaths: string[] }) | null {
  const warnings: string[] = [];
  // Bundle → Set (J), wenn der Artikel nur aus der Bundle-Variation besteht; Bestandteile
  // („bundle_item“) sind normale Ware
  const bundles = variations.filter((v) => v.bundleType === "bundle");
  let usable = variations.filter((v) => v.bundleType !== "bundle");
  const isSet = usable.length === 0 && bundles.length > 0;
  if (isSet) usable = [bundles.find((v) => v.isMain) ?? bundles[0]!];
  if (usable.length === 0) return null;
  const main = usable.find((v) => v.isMain) ?? usable[0]!;
  const title = text?.name?.trim() || main.number;
  const label = `„${title}“`;
  const rateOf = (v: PlentyVariation) => {
    const rate = v.vatId === undefined ? undefined : context.vat.get(v.vatId);
    if (rate === undefined) return defaultTaxRate;
    if (!(TAX_RATES as readonly number[]).includes(rate)) {
      warnings.push(
        `${label}: Steuersatz ${rate} % gibt es hier nicht, ${defaultTaxRate} % gesetzt.`,
      );
      return defaultTaxRate;
    }
    return rate;
  };
  const priceOf = (v: PlentyVariation) => {
    const prices = v.variationSalesPrices ?? [];
    const entry =
      prices.find((p) => p.salesPriceId === context.salesPriceId) ??
      (context.salesPriceId === null ? prices[0] : undefined);
    if (!entry) return null;
    const value = Number(entry.price);
    return Number.isFinite(value) ? Math.round(value * 100) : null;
  };
  const eanOf = (v: PlentyVariation) => {
    const codes = (v.variationBarcodes ?? []).map((b) => b.code?.trim()).filter(Boolean);
    const valid = codes.find((c) => isValidEan(c!));
    if (!valid && codes.length) {
      warnings.push(`${label}: ${codes[0]} ist keine gültige EAN und wird weggelassen.`);
    }
    return valid ?? null;
  };
  const stockOf = (v: PlentyVariation) => Math.max(0, Math.floor(context.stock.get(v.id) ?? 0));

  const images: MappedProduct["images"] = [];
  const addImages = (list: PlentyImage[] | undefined, variantSku?: string) => {
    for (const image of [...(list ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
      if (!image.url) continue;
      const existing = images.find((i) => i.id === String(image.id));
      if (existing) {
        if (variantSku && !existing.variantSku) existing.variantSku = variantSku;
        continue;
      }
      images.push({
        id: String(image.id),
        url: image.url,
        alt: "",
        ...(variantSku ? { variantSku } : {}),
      });
    }
  };
  addImages(item.itemImages);

  // Variationen mit Attributen sind die Varianten; eine Hauptvariation ohne Attribute ist dann
  // nur die Vorlage. Ohne Attribute gibt es genau einen Artikel (die Hauptvariation).
  const withAttributes = usable.filter((v) => (v.variationAttributeValues ?? []).length > 0);
  let options: ImportGroup["options"] = [];
  let variants: ImportGroup["variants"];
  if (withAttributes.length === 0) {
    if (usable.length > 1) {
      warnings.push(
        `${label}: ${usable.length} Variationen ohne Attribute – nur die Hauptvariation übernommen.`,
      );
    }
    variants = [
      {
        line: 0,
        sku: main.number,
        ean: eanOf(main),
        priceGross: priceOf(main),
        taxRate: rateOf(main),
        optionValues: {},
        stock: stockOf(main),
        minStock: null,
        weight: null,
      },
    ];
  } else {
    const groups = new Map<number, { name: string; position: number; values: string[] }>();
    for (const v of withAttributes) {
      for (const a of v.variationAttributeValues ?? []) {
        const attribute = context.attributes.get(a.attributeId);
        const value = context.values.get(a.valueId);
        if (!attribute || !value) continue;
        const entry = groups.get(a.attributeId) ?? { ...attribute, values: [] };
        if (!entry.values.includes(value)) entry.values.push(value);
        groups.set(a.attributeId, entry);
      }
    }
    const ordered = [...groups.entries()].sort((a, b) => a[1].position - b[1].position);
    if (ordered.length > MAX_OPTIONS) {
      warnings.push(`${label}: mehr als ${MAX_OPTIONS} Attribute, nur die ersten übernommen.`);
    }
    const kept = ordered.slice(0, MAX_OPTIONS);
    options = kept.map(([, g]) => ({ name: g.name, values: g.values }));
    const keptIds = new Set(kept.map(([id]) => id));
    if (withAttributes.length > MAX_VARIANTS) {
      warnings.push(
        `${label}: ${withAttributes.length} Varianten, übernommen werden ${MAX_VARIANTS}.`,
      );
    }
    variants = withAttributes.slice(0, MAX_VARIANTS).map((v) => {
      addImages(v.images, v.number);
      return {
        line: 0,
        sku: v.number,
        ean: eanOf(v),
        // Varianten ohne eigenen Preis erben den der Hauptvariation
        priceGross: priceOf(v) ?? priceOf(main),
        taxRate: rateOf(v),
        optionValues: Object.fromEntries(
          (v.variationAttributeValues ?? [])
            .filter((a) => keptIds.has(a.attributeId))
            .map((a) => [
              context.attributes.get(a.attributeId)!.name,
              context.values.get(a.valueId) ?? "",
            ]),
        ),
        stock: stockOf(v),
        minStock: null,
        weight: null,
      };
    });
  }
  for (const v of variants) {
    if (v.priceGross === null) warnings.push(`${label} (${v.sku}): kein Standard-Verkaufspreis.`);
  }
  if (!isSet && bundles.length > 0)
    warnings.push(
      `${label}: Bundle-Variationen neben normalen Variationen – nur diese übernommen.`,
    );
  const setComponents = isSet
    ? (usable[0]!.variationBundles ?? []).flatMap((b) => {
        const quantity = Math.round(Number(b.componentQuantity));
        return quantity > 0 ? [{ ref: String(b.componentVariationId), quantity }] : [];
      })
    : [];
  if (isSet) {
    for (const v of variants) v.stock = null;
    if (setComponents.length === 0)
      warnings.push(`${label}: Bundle ohne Bestandteile – als leeres Set übernommen.`);
  }

  const categoryId =
    main.variationDefaultCategory?.[0]?.branchId ??
    [...(main.variationCategories ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]
      ?.categoryId;
  const category = categoryId === undefined ? undefined : context.categories.get(categoryId);
  // Adressen im plentyShop: /<urlPath>_<Artikel-ID>[_<Variations-ID>], älter /<urlPath>/a-<ID>
  const urlPath = text?.urlPath?.replace(/^\/+|\/+$/g, "");
  const oldPaths = urlPath
    ? [
        `/${urlPath}_${item.id}`,
        ...usable.map((v) => `/${urlPath}_${item.id}_${v.id}`),
        `/${urlPath}/a-${item.id}`,
      ]
    : [];
  oldPaths.push(`/a-${item.id}`);
  return {
    group: {
      key: String(item.id),
      line: 0,
      slug: null,
      title,
      description: htmlToText(text?.description || text?.previewDescription || ""),
      category: category?.name || null,
      active: usable.some((v) => v.isActive),
      options,
      variants,
    },
    images,
    collection: null,
    warnings,
    oldPaths: [...new Set(oldPaths)],
    categoryOldPaths: category?.path ? [category.path] : [],
    variantRefs: Object.fromEntries(
      usable
        .filter((v) => variants.some((x) => x.sku === v.number))
        .map((v) => [String(v.id), v.number]),
    ),
    ...(isSet ? { setComponents } : {}),
  };
}

export function mapPlentyContact(
  contact: PlentyContact,
  countries: Map<number, string>,
): CustomerInput | null {
  const email = contact.email?.trim().toLowerCase() || null;
  if (!email) return null;
  const addresses = contact.addresses ?? [];
  const ofType = (type: number) => addresses.find((a) => a.pivot?.typeId === type);
  const billing = ofType(1) ?? addresses[0];
  const shipping = ofType(2);
  const toAddress = (a: (typeof addresses)[number] | undefined) => {
    if (!a?.address1 || !a.postalCode || !a.town) return null;
    const name =
      [a.name2, a.name3].filter(Boolean).join(" ") ||
      [contact.firstName, contact.lastName].filter(Boolean).join(" ") ||
      a.name1 ||
      email;
    return {
      name,
      ...(a.name1 && a.name1 !== name ? { company: a.name1 } : {}),
      street: [a.address1, a.address2].filter(Boolean).join(" "),
      ...(a.address3 ? { street2: a.address3 } : {}),
      postalCode: a.postalCode,
      city: a.town,
      country: (a.countryId !== undefined && countries.get(a.countryId)) || "DE",
    };
  };
  const billingAddress = toAddress(billing);
  const shippingAddress = shipping && shipping.id !== billing?.id ? toAddress(shipping) : null;
  return {
    email,
    firstName: contact.firstName ?? billing?.name2 ?? "",
    lastName: contact.lastName ?? billing?.name3 ?? "",
    company: billing?.name1 || null,
    phone: contact.privatePhone || contact.privateMobile || billing?.phone || null,
    billingAddress,
    shippingAddress,
    note: `Aus plentyONE übernommen${contact.number ? ` (Kundennummer ${contact.number})` : ""}`,
  };
}
