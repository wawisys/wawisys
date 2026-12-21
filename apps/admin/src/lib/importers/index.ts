import type { CustomerInput, ImportSource } from "@wawisys/db";
import {
  BILLBEE_API_URL,
  BillbeeClient,
  BillbeeError,
  getAccessToken,
  mapBillbeeCustomer,
  mapBillbeeProduct,
  mapCustomer,
  mapProduct,
  mapShopwareCustomer,
  mapShopwareProduct,
  mapWooCustomer,
  mapWooProduct,
  ShopifyClient,
  ShopifyError,
  ShopwareClient,
  ShopwareError,
  mapPlentyContact,
  plentyArchive,
  weclappArchive,
  type ArchivePage,
  mapPlentyProduct,
  PlentyClient,
  PlentyError,
  mapWeclappCustomer,
  mapWeclappProducts,
  WeclappClient,
  WeclappError,
  WooClient,
  WooError,
  type MappedProduct,
  type ShopifyCredentials,
  type ShopwareCredentials,
  type BillbeeCredentials,
  type PlentyCredentials,
  type WeclappCredentials,
  type WooCredentials,
} from "@wawisys/import";
import { env } from "../env";
import { open } from "../secret-box";
import { safeFetch } from "../safe-fetch";
import { checkWebhookUrl, WebhookUrlError } from "../webhooks/url-check";

/*
 * Quellen für den Umzug (ENTSCHEIDUNGEN.md, Punkte 23 und 24). Jede Quelle liefert Artikel,
 * Kunden und feste Weiterleitungen in derselben Form; Abgleich, Bilder, Bericht und
 * Weiterleitungen erledigt der gemeinsame Job (lib/jobs/shop-import.ts).
 */

export type Provider = "shopify" | "woocommerce" | "shopware" | "plenty" | "weclapp" | "billbee";
/** wawi: Warenwirtschaft; redirects: die Quelle hat einen Shop mit alten Adressen */
export const PROVIDERS: Record<
  Provider,
  { label: string; kind: "shop" | "wawi"; redirects: boolean }
> = {
  shopify: { label: "Shopify", kind: "shop", redirects: true },
  woocommerce: { label: "WooCommerce", kind: "shop", redirects: true },
  shopware: { label: "Shopware 6", kind: "shop", redirects: true },
  plenty: { label: "plentyONE", kind: "wawi", redirects: true },
  weclapp: { label: "weclapp", kind: "wawi", redirects: false },
  billbee: { label: "Billbee", kind: "wawi", redirects: false },
};

export type SourceCredentials =
  | ShopifyCredentials
  | WooCredentials
  | ShopwareCredentials
  | PlentyCredentials
  | WeclappCredentials
  | BillbeeCredentials;

export function isProvider(value: string): value is Provider {
  return Object.hasOwn(PROVIDERS, value);
}

/** Fehler, die der Händler verstehen und beheben kann (falscher Schlüssel, Adresse …) */
export class SourceError extends Error {}

export interface SourceItem extends MappedProduct {
  /** Alte Adressen dieses Artikels bzw. seiner Kategorie (Pfade ohne Domain) */
  oldPaths: string[];
  categoryOldPaths: string[];
}

export interface SourceSession {
  name: string;
  currency: string;
  productsTotal: number;
  /** Steuersätze, die die Quelle selbst kennt (z. B. WooCommerce-Steuerklassen) */
  suggestedTaxByType: Record<string, number>;
  products(settings: ImportSource["settings"]): AsyncGenerator<SourceItem[]>;
  customers(): AsyncGenerator<{ externalId: string; input: CustomerInput | null }[]>;
  staticRedirects: [from: string, to: string][];
  imageAllowed(url: URL): boolean;
  /** Zugang für den Bild-Download, wenn die Quelle Bilder nicht öffentlich ausliefert */
  imageHeaders?: Record<string, string>;
  /** Zusätzliche Prüfung je Bild (DNS gegen interne Ziele), wenn Bilder auf beliebigen Hosts liegen */
  imageCheck?: (url: URL) => Promise<void>;
  /** Hinweise der Quelle während des Lesens, z. B. übersprungene Artikelarten */
  notices: string[];
  /** Aufträge, Rechnungen und Gutschriften als Archiv (Phase I) – weclapp und plentyONE */
  archive?: (period: { from: string; to: string }) => AsyncGenerator<ArchivePage>;
  /** Theme-Konfiguration der Quelle (Phase U, U2) – bisher nur Shopware 6 */
  designConfig?: () => Promise<{ name: string; fields: Record<string, unknown> } | null>;
}

const testHost = (url: string | undefined) => (url ? new URL(url).host : null);

// ---------------------------------------------------------------- Shopify

/** Echter Shop oder (nur in Tests) der nachgebaute Server */
const shopifyBase = (domain: string) => env.SHOPIFY_TEST_URL ?? `https://${domain}`;

async function openShopify(
  domain: string,
  credentials: ShopifyCredentials,
): Promise<SourceSession> {
  const base = shopifyBase(domain);
  let client: ShopifyClient;
  let info;
  try {
    client = new ShopifyClient(
      domain,
      await getAccessToken(domain, credentials, fetch, base),
      fetch,
      undefined,
      base,
    );
    info = await client.shopInfo();
  } catch (error) {
    if (error instanceof ShopifyError) throw new SourceError(error.message);
    throw error;
  }
  return {
    name: info.name,
    currency: info.currencyCode,
    productsTotal: info.products,
    suggestedTaxByType: {},
    async *products(settings) {
      for await (const page of client.products()) {
        yield page.map((p) => {
          const mapped = mapProduct(p, { ...settings, taxesIncluded: info.taxesIncluded });
          return {
            ...mapped,
            oldPaths: [`/products/${p.handle}`],
            categoryOldPaths: mapped.collection ? [`/collections/${mapped.collection.handle}`] : [],
          };
        });
      }
    },
    async *customers() {
      try {
        for await (const page of client.customers()) {
          yield page.map((c) => ({ externalId: c.id, input: mapCustomer(c) }));
        }
      } catch (error) {
        if (error instanceof ShopifyError) {
          throw new SourceError(
            "Kunden nicht lesbar – in der Shopify-App read_customers und den Zugriff auf Kundendaten freigeben.",
          );
        }
        throw error;
      }
    },
    staticRedirects: [
      ["/collections/all", "/alle"],
      ["/collections", "/alle"],
      ["/products", "/alle"],
      ["/cart", "/"],
      ["/search", "/alle"],
    ],
    // Bilder nur von Shopifys CDN (im Test vom Nachbau)
    imageAllowed: (url) =>
      (url.protocol === "https:" && url.hostname === "cdn.shopify.com") ||
      url.host === testHost(env.SHOPIFY_TEST_URL),
    notices: [],
  };
}

// ---------------------------------------------------------------- WooCommerce

/** Shop-Adresse vor jedem Aufruf gegen interne Ziele prüfen (SSRF), außer im Test */
async function checkedBase(base: string, testUrl: string | undefined): Promise<string> {
  if (testUrl) return testUrl;
  try {
    const url = await checkWebhookUrl(base, { allowPrivate: env.NODE_ENV !== "production" });
    return url.origin;
  } catch (error) {
    if (error instanceof WebhookUrlError) throw new SourceError(`Shop-Adresse: ${error.message}`);
    throw error;
  }
}

async function openWoo(base: string, credentials: WooCredentials): Promise<SourceSession> {
  const origin = await checkedBase(base, env.WOOCOMMERCE_TEST_URL);
  const client = new WooClient(origin, credentials, safeFetch);
  let info;
  try {
    info = await client.info();
  } catch (error) {
    if (error instanceof WooError) throw new SourceError(error.message);
    throw new SourceError("Der Shop ist nicht erreichbar – Adresse prüfen.");
  }
  // Bilder nur vom Shop selbst (mit und ohne www)
  const shopHost = new URL(base).hostname.replace(/^www\./, "");
  const notices: string[] = [];
  return {
    notices,
    name: info.name,
    currency: info.currency,
    productsTotal: info.products,
    suggestedTaxByType: info.taxClasses,
    async *products(settings) {
      for await (const page of client.products()) {
        const items: SourceItem[] = [];
        for (const p of page) {
          if (p.type === "grouped" || p.type === "external") {
            notices.push(
              `„${p.name}“: ${p.type === "grouped" ? "gruppierte" : "externe"} Artikel werden nicht übernommen.`,
            );
            continue;
          }
          const variations = p.type === "variable" ? await client.variations(p.id) : [];
          const mapped = mapWooProduct(p, variations, {
            ...settings,
            pricesIncludeTax: info.pricesIncludeTax,
          });
          items.push({
            ...mapped,
            categoryOldPaths: mapped.categorySlug
              ? [
                  `/product-category/${mapped.categorySlug}`,
                  `/produkt-kategorie/${mapped.categorySlug}`,
                ]
              : [],
          });
        }
        yield items;
      }
    },
    async *customers() {
      try {
        for await (const page of client.customers()) {
          yield page.map((c) => ({ externalId: String(c.id), input: mapWooCustomer(c) }));
        }
      } catch (error) {
        if (error instanceof WooError)
          throw new SourceError(`Kunden nicht lesbar: ${error.message}`);
        throw error;
      }
    },
    staticRedirects: [
      ["/shop", "/alle"],
      ["/warenkorb", "/"],
      ["/cart", "/"],
      ["/checkout", "/kasse"],
    ],
    imageAllowed: (url) => {
      const host = url.hostname.replace(/^www\./, "");
      if (env.WOOCOMMERCE_TEST_URL) return url.host === testHost(env.WOOCOMMERCE_TEST_URL);
      return url.protocol === "https:" && host === shopHost;
    },
  };
}

// ---------------------------------------------------------------- Shopware 6

async function openShopware(
  base: string,
  credentials: ShopwareCredentials,
): Promise<SourceSession> {
  const origin = await checkedBase(base, env.SHOPWARE_TEST_URL);
  const client = new ShopwareClient(origin, credentials, safeFetch);
  let info;
  try {
    info = await client.info();
  } catch (error) {
    if (error instanceof ShopwareError) throw new SourceError(error.message);
    throw new SourceError("Der Shop ist nicht erreichbar – Adresse prüfen.");
  }
  // Bilder vom Shop und seinen Subdomains (Shopware legt Medien oft auf media.… oder ein CDN)
  const shopHost = new URL(base).hostname.replace(/^www\./, "");
  const wrap = <T>(gen: () => AsyncGenerator<T>) =>
    async function* () {
      try {
        yield* gen();
      } catch (error) {
        if (error instanceof ShopwareError) throw new SourceError(error.message);
        throw error;
      }
    };
  return {
    name: info.name,
    currency: info.currency,
    productsTotal: info.products,
    suggestedTaxByType: {},
    designConfig: async () => {
      try {
        return await client.themeConfiguration();
      } catch (error) {
        if (error instanceof ShopwareError)
          throw new SourceError(
            "Shopware gibt die Theme-Einstellungen nicht heraus – der Integration fehlt vermutlich das Leserecht für Themes.",
          );
        throw error;
      }
    },
    products: (settings) =>
      wrap(async function* () {
        for await (const page of client.products()) {
          yield page.map((p) => mapShopwareProduct(p, settings.defaultTaxRate));
        }
      })(),
    customers: wrap(async function* () {
      for await (const page of client.customers()) {
        yield page.map((c) => ({ externalId: c.id, input: mapShopwareCustomer(c) }));
      }
    }),
    staticRedirects: [
      ["/checkout/cart", "/"],
      ["/checkout/confirm", "/kasse"],
      ["/search", "/alle"],
      ["/account", "/"],
    ],
    imageAllowed: (url) => {
      if (env.SHOPWARE_TEST_URL) return url.host === testHost(env.SHOPWARE_TEST_URL);
      return (
        url.protocol === "https:" &&
        (url.hostname === shopHost || url.hostname.endsWith(`.${shopHost}`))
      );
    },
    notices: [],
  };
}

// ---------------------------------------------------------------- plentyONE

/** plentyONE-CDN bzw. das eigene System; Bilder sind öffentlich */
const PLENTY_IMAGE_HOSTS =
  /(^|\.)(plentymarkets\.com|plentysystems\.com|plentymarkets-cloud\d*\.com)$/;

async function openPlenty(base: string, credentials: PlentyCredentials): Promise<SourceSession> {
  const origin = await checkedBase(base, env.PLENTY_TEST_URL);
  const client = new PlentyClient(origin, credentials, safeFetch);
  const wrap = <T>(gen: () => AsyncGenerator<T>) =>
    async function* () {
      try {
        yield* gen();
      } catch (error) {
        if (error instanceof PlentyError) throw new SourceError(error.message);
        throw error;
      }
    };
  let info;
  try {
    info = await client.info();
  } catch (error) {
    if (error instanceof PlentyError) throw new SourceError(error.message);
    throw new SourceError("plentyONE ist nicht erreichbar – Adresse prüfen.");
  }
  const systemHost = new URL(base).hostname.replace(/^www\./, "");
  const notices: string[] = [];
  return {
    notices,
    name: info.name,
    currency: "EUR",
    productsTotal: info.products,
    suggestedTaxByType: {},
    products: (settings) =>
      wrap(async function* () {
        const context = await client.context();
        for await (const page of client.articles()) {
          const items: SourceItem[] = [];
          for (const article of page) {
            const mapped = mapPlentyProduct(article, context, settings.defaultTaxRate);
            if (mapped) items.push(mapped);
            else notices.push(`Artikel ${article.item.id}: Sets/Bundles werden nicht übernommen.`);
          }
          yield items;
        }
      })(),
    archive: (period) =>
      wrap(async function* () {
        for await (const page of plentyArchive(client, period)) {
          yield {
            documents: page.documents,
            pdf: async (doc: ArchivePage["documents"][number]) => {
              try {
                return await page.pdf(doc);
              } catch (error) {
                if (error instanceof PlentyError) throw new SourceError(error.message);
                throw error;
              }
            },
          };
        }
      })(),
    customers: wrap(async function* () {
      const countries = await client.countries();
      for await (const page of client.customers()) {
        yield page.map((c) => ({
          externalId: String(c.id),
          input: mapPlentyContact(c, countries),
        }));
      }
    }),
    // Feste Seiten des plentyShops (LTS/Ceres)
    staticRedirects: [
      ["/basket", "/"],
      ["/checkout", "/kasse"],
      ["/search", "/alle"],
      ["/my-account", "/"],
    ],
    imageAllowed: (url) => {
      if (env.PLENTY_TEST_URL) return url.host === testHost(env.PLENTY_TEST_URL);
      const host = url.hostname;
      return (
        url.protocol === "https:" &&
        (PLENTY_IMAGE_HOSTS.test(host) || host === systemHost || host.endsWith(`.${systemHost}`))
      );
    },
  };
}

// ---------------------------------------------------------------- weclapp

/** Nur echte weclapp-Instanzen (https://<firma>.weclapp.com), im Test der Nachbau */
async function openWeclapp(base: string, credentials: WeclappCredentials): Promise<SourceSession> {
  const origin = env.WECLAPP_TEST_URL ?? base;
  if (!env.WECLAPP_TEST_URL && !/^https:\/\/[a-z0-9-]+\.weclapp\.com$/.test(base)) {
    throw new SourceError("Bitte die weclapp-Adresse angeben, z. B. firma.weclapp.com.");
  }
  const client = new WeclappClient(origin, credentials);
  const wrap = <T>(gen: () => AsyncGenerator<T>) =>
    async function* () {
      try {
        yield* gen();
      } catch (error) {
        if (error instanceof WeclappError) throw new SourceError(error.message);
        throw error;
      }
    };
  let info;
  try {
    info = await client.info();
  } catch (error) {
    if (error instanceof WeclappError) throw new SourceError(error.message);
    throw new SourceError("weclapp ist nicht erreichbar – Adresse prüfen.");
  }
  const notices: string[] = [];
  let variantArticles: Awaited<ReturnType<WeclappClient["variantArticles"]>> = [];
  try {
    variantArticles = await client.variantArticles();
  } catch (error) {
    if (error instanceof WeclappError) throw new SourceError(error.message);
    throw error;
  }
  const memberCount = variantArticles.reduce((n, v) => n + (v.variants?.length ?? 0), 0);
  return {
    notices,
    name: info.name,
    currency: info.currency,
    // Varianten zählen als ein Artikel je Variantenartikel
    productsTotal: Math.max(0, info.products - memberCount) + variantArticles.length,
    suggestedTaxByType: {},
    products: (settings) =>
      wrap(async function* () {
        const context = await client.context();
        const options = {
          defaultTaxRate: settings.defaultTaxRate,
          imageUrl: (a: string, i: string) => client.imageUrl(a, i),
        };
        const members = new Set(
          variantArticles.flatMap((v) => (v.variants ?? []).map((m) => m.articleId)),
        );
        // Einzelartikel; Varianten kommen danach je Variantenartikel gesammelt
        for await (const page of client.articles()) {
          yield page
            .filter((a) => !members.has(a.id))
            .map((a) => mapWeclappProducts([a], context, options));
        }
        for (const variant of variantArticles) {
          const ids = (variant.variants ?? []).map((m) => m.articleId);
          const articles = (await client.articlesById(ids.slice(0, 1000))).filter(
            (a) => a.articleType === undefined || ["STORABLE", "BASIC"].includes(a.articleType),
          );
          if (articles.length === 0) continue;
          yield [mapWeclappProducts(articles, context, options, variant)];
        }
      })(),
    archive: (period) =>
      wrap(async function* () {
        for await (const page of weclappArchive(client, period)) {
          yield {
            documents: page.documents,
            pdf: async (doc: ArchivePage["documents"][number]) => {
              try {
                return await page.pdf(doc);
              } catch (error) {
                if (error instanceof WeclappError) throw new SourceError(error.message);
                throw error;
              }
            },
          };
        }
      })(),
    customers: wrap(async function* () {
      for await (const page of client.customers()) {
        yield page.map((c) => ({ externalId: c.id, input: mapWeclappCustomer(c) }));
      }
    }),
    // weclapp hat keinen eigenen Shop – keine alten Adressen
    staticRedirects: [],
    imageAllowed: (url) => url.origin === origin,
    imageHeaders: client.authHeaders,
  };
}

// ---------------------------------------------------------------- Billbee

/** Ohne Entwicklerschlüssel von wawisys geht Billbee nicht (bei Billbee je Anwendung beantragt) */
export const billbeeAvailable = () => Boolean(env.BILLBEE_API_KEY);

async function openBillbee(credentials: BillbeeCredentials): Promise<SourceSession> {
  if (!env.BILLBEE_API_KEY) {
    throw new SourceError(
      "Die Billbee-Anbindung ist noch nicht freigeschaltet (Entwicklerschlüssel fehlt).",
    );
  }
  const client = new BillbeeClient(
    env.BILLBEE_API_KEY,
    credentials,
    fetch,
    env.BILLBEE_TEST_URL ?? BILLBEE_API_URL,
  );
  const wrap = <T>(gen: () => AsyncGenerator<T>) =>
    async function* () {
      try {
        yield* gen();
      } catch (error) {
        if (error instanceof BillbeeError) throw new SourceError(error.message);
        throw error;
      }
    };
  let info;
  try {
    info = await client.info();
  } catch (error) {
    if (error instanceof BillbeeError) throw new SourceError(error.message);
    throw new SourceError("Billbee ist gerade nicht erreichbar.");
  }
  const notices: string[] = [];
  return {
    notices,
    name: `Billbee (${credentials.username})`,
    currency: "EUR",
    productsTotal: info.products,
    suggestedTaxByType: {},
    products: (settings) =>
      wrap(async function* () {
        for await (const page of client.products()) {
          const items: SourceItem[] = [];
          for (const product of page) {
            const mapped = mapBillbeeProduct(product, settings.defaultTaxRate);
            if (mapped) items.push(mapped);
            else
              notices.push(
                `Artikel ${product.SKU || product.Id}: Stücklisten werden nicht übernommen.`,
              );
          }
          yield items;
        }
      })(),
    customers: wrap(async function* () {
      const addresses = await client.addresses();
      for await (const page of client.customers()) {
        yield page.map((c) => ({
          externalId: String(c.Id),
          input: mapBillbeeCustomer(c, addresses.get(c.Id) ?? []),
        }));
      }
    }),
    staticRedirects: [],
    imageAllowed: (url) =>
      env.BILLBEE_TEST_URL
        ? url.host === testHost(env.BILLBEE_TEST_URL)
        : url.protocol === "https:",
    imageCheck: async (url) => {
      if (env.BILLBEE_TEST_URL) return;
      try {
        await checkWebhookUrl(url.toString(), { allowPrivate: env.NODE_ENV !== "production" });
      } catch (error) {
        if (error instanceof WebhookUrlError) throw new SourceError(`Bild: ${error.message}`);
        throw error;
      }
    },
  };
}

// ---------------------------------------------------------------- Gemeinsam

export function openSource(source: ImportSource): Promise<SourceSession> {
  const credentials = JSON.parse(
    open(source.secretEncrypted, "import_sources.secret_encrypted", source.tenantId),
  ) as unknown;
  if (source.provider === "shopify") {
    return openShopify(source.shopDomain, credentials as ShopifyCredentials);
  }
  if (source.provider === "woocommerce") {
    return openWoo(source.shopDomain, credentials as WooCredentials);
  }
  if (source.provider === "shopware") {
    return openShopware(source.shopDomain, credentials as ShopwareCredentials);
  }
  if (source.provider === "weclapp") {
    return openWeclapp(source.shopDomain, credentials as WeclappCredentials);
  }
  if (source.provider === "plenty") {
    return openPlenty(source.shopDomain, credentials as PlentyCredentials);
  }
  if (source.provider === "billbee") return openBillbee(credentials as BillbeeCredentials);
  throw new SourceError(`Unbekannte Quelle ${source.provider}.`);
}

/** Beim Verbinden: Zugang prüfen, ohne zu speichern */
export function testSource(
  provider: Provider,
  address: string,
  credentials: SourceCredentials,
): Promise<SourceSession> {
  if (provider === "weclapp") return openWeclapp(address, credentials as WeclappCredentials);
  if (provider === "plenty") return openPlenty(address, credentials as PlentyCredentials);
  if (provider === "billbee") return openBillbee(credentials as BillbeeCredentials);
  if (provider === "shopify") return openShopify(address, credentials as ShopifyCredentials);
  if (provider === "shopware") return openShopware(address, credentials as ShopwareCredentials);
  return openWoo(address, credentials as WooCredentials);
}
