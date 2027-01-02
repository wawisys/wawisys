import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { parseConsentConfig, type ConsentConfig } from "@wawisys/consent";
import {
  activeChatgptAdsSettings,
  activeConsentSettings,
  contentPreviewValid,
  getLegalPages,
  getShopFront,
  listShippingZones,
  previewTheme,
  primaryDomain,
  resolveTheme,
  schema,
  withTenant,
  eq,
  FONT_PAIRS,
  RADII,
  readableOn,
  SPACINGS,
  tenantLimits,
  sanitizeCustomCss,
  CARD_SHADOWS,
  CUSTOM_FONT,
  DEFAULT_ADVANCED,
  effectiveTheme,
  homeSections,
  HEADING_WEIGHTS,
  TILE_ASPECTS,
  TRACKINGS,
  TYPE_SCALES,
  type FontChoice,
  verificationMetadata,
  type FontName,
} from "@wawisys/db";
import { db } from "./db";
import { EDITOR_HEADER } from "./editor";
import { secretKeys } from "./secret-keys";
import { getShop } from "./shop";

/** Cookie der Entwurfs-Vorschau (Phase G) – je Shop, weil lokal alle Shops unter localhost liegen */
export const previewCookie = (shopId: string) => `wws_vorschau_${shopId.slice(0, 8)}`;

/** Cookie der Inhalts-Vorschau: Artikel, Seiten und Beiträge auch vor dem Veröffentlichen */
export const contentPreviewCookie = (shopId: string) => `wws_inhalte_${shopId.slice(0, 8)}`;

/**
 * Shop, Firma und Theme zum internen Schlüssel – einmal pro Anfrage. Mit gültigem Vorschau-Cookie
 * zeigt der Shop den Entwurf statt des veröffentlichten Designs (preview: true).
 */
export const getFront = cache(async (key: string) => {
  const shop = await getShop(key);
  if (!shop) return null;
  // Editor-Modus (Phase W): Token als Parameter (Proxy → Header), sonst das Cookie der Vorschau
  const editorToken = (await headers()).get(EDITOR_HEADER);
  const jar = await cookies();
  const previewToken = editorToken ?? jar.get(previewCookie(shop.shopId))?.value;
  const contentToken = jar.get(contentPreviewCookie(shop.shopId))?.value;
  const drafts = contentToken
    ? contentPreviewValid(contentToken, shop.shopId, secretKeys())
    : false;
  const data = await withTenant(db, shop.tenantId, async (tx) => {
    const front = await getShopFront(tx, shop.shopId);
    const [tenant] = await tx
      .select({ taxMode: schema.tenants.taxMode })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, shop.tenantId));
    return {
      front,
      smallBusiness: tenant?.taxMode === "small_business",
      zones: await listShippingZones(tx),
      legal: await getLegalPages(tx),
      primaryDomain: await primaryDomain(tx, shop.shopId),
      draft: previewToken ? await previewTheme(tx, shop.shopId, previewToken) : null,
      consent: await activeConsentSettings(tx),
      chatgptAds: await activeChatgptAdsSettings(tx),
      limits: (await tenantLimits(tx)).limits,
    };
  });
  if (!data.front) return null;
  // Erweiterte Gestaltung nur in Shop und Team (ENTSCHEIDUNGEN 43); gespeichert bleibt sie trotzdem
  const theme = effectiveTheme(
    data.draft ?? resolveTheme(data.front.shop.themeSettings),
    data.limits.design,
  );
  return {
    shop,
    company: data.front.company,
    theme,
    preview: data.draft !== null,
    /** Im Seiten-Editor des Admins eingebettet (gültiges Token als Parameter) */
    editor: editorToken !== null && data.draft !== null,
    /** Vorschau aus dem Admin: auch Entwürfe und inaktive Artikel zeigen (noindex, Hinweisbalken) */
    drafts,
    /** Suchmaschinen dürfen den geöffneten Shop aufnehmen (sonst noindex, lib/indexing.ts) */
    searchIndexing: data.front.shop.searchIndexing,
    /** KI-Crawler im robots.txt zulassen (SEO-Bereich → KI-Suchmaschinen) */
    aiCrawlers: data.front.shop.aiCrawlers,
    /** Bestätigungs-Tags (SEO-Bereich): Google, Meta, Bing, Pinterest – auf jeder Seite */
    verification: verificationMetadata(data.front.shop.siteVerification),
    /** SEO-Bereich: Titel und Meta-Beschreibung der Startseite (leer = Shopname bzw. Hero-Text) */
    seo: {
      seoTitle: data.front.shop.seoTitle,
      seoDescription: data.front.shop.seoDescription,
      /** GEO: häufige Fragen der Startseite */
      faq: data.front.shop.seoFaq,
    },
    smallBusiness: data.smallBusiness,
    zones: data.zones,
    legal: data.legal,
    primaryDomain: data.primaryDomain,
    /** App „Cookie-Banner“: installiert und eingeschaltet, sonst null (kein Banner, kein Tracking) */
    consent: consentConfig(data.consent),
    /** App „ChatGPT Ads“: OpenAI-Pixel nur mit Cookie-Banner (lädt erst nach Einwilligung) */
    openaiPixel: openaiPixel(data.chatgptAds, consentConfig(data.consent)),
    /** Tarif Start oder ohne Abo: „Shop mit wawisys“ in der Fußzeile (T2) */
    badge: data.limits.badge,
    /** Ab Tarif Shop: Blöcke verbundener Apps auf der Artikelseite (Sprint F3) */
    appBlocks: data.limits.api,
  };
});

function consentConfig(raw: Record<string, unknown> | null): ConsentConfig | null {
  if (!raw) return null;
  const config = parseConsentConfig(raw);
  return config.enabled ? config : null;
}

function openaiPixel(
  ads: {
    conversionsEnabled: boolean;
    pixelId: string;
    pixelOrder: boolean;
    consentCategory: string;
  } | null,
  consent: ConsentConfig | null,
): { pixelId: string; category: string; measureOrders: boolean } | null {
  if (!ads?.conversionsEnabled || !ads.pixelId || !consent) return null;
  // Kategorie muss im Banner existieren und darf nicht „immer aktiv“ sein – sonst lädt nichts
  const category = consent.categories.find((c) => c.key === ads.consentCategory);
  if (!category || category.required) return null;
  return { pixelId: ads.pixelId, category: category.key, measureOrders: ads.pixelOrder };
}

export type Front = NonNullable<Awaited<ReturnType<typeof getFront>>>;

/** Basis-Pfad für Links („“ auf eigener Domain, „/s/demo“ lokal im Pfad-Modus), vom Proxy gesetzt */
export async function shopBase(): Promise<string> {
  return (await headers()).get("x-shop-base") ?? "";
}

/**
 * Eigene Domain ist Hauptadresse: Subdomain und alle anderen Domains (z. B. www) leiten dauerhaft
 * dorthin – Seiten über das Layout, robots.txt und sitemap.xml selbst. Nicht im lokalen
 * Pfad-Modus und nicht für Webhooks (Mollie), die bleiben auf jeder Adresse erreichbar.
 */
export async function primaryRedirect(front: Front, key: string): Promise<string | null> {
  if (!front.primaryDomain || (await shopBase()) !== "") return null;
  if (decodeURIComponent(key) === front.primaryDomain) return null;
  const path = (await headers()).get("x-shop-path") ?? "/";
  return `https://${front.primaryDomain}${path}`;
}

/**
 * Kopfzeile transparent über dem Banner (Theme v3)? Nur auf der Startseite, wenn dort zuerst ein
 * Banner mit Bild steht – sonst stünde helle Schrift auf heller Fläche.
 */
export async function headerOverlay(front: Front): Promise<boolean> {
  const { theme } = front;
  if (!theme.advanced.header.transparent) return false;
  if (theme.homeLayout === "ruhig") return false;
  // Über einem Laufband (Kopfbereich, Phase W) läge die Kopfzeile sonst darauf
  if (theme.templates.header.some((s) => s.visible)) return false;
  const first = homeSections(theme).find((s) => s.visible);
  if (first?.type !== "hero" || !first.settings.image) return false;
  return ((await headers()).get("x-shop-path") ?? "/").split("?")[0] === "/";
}

/**
 * Seiten, auf denen nie Zusatz-CSS gilt: Kasse, Zahlung, Bestellstatus, Widerruf, Kündigung (G6),
 * Kundenportal (S4)
 */
const PLAIN_PATHS = /^\/(kasse|zahlung|bestellung|vertrag-widerrufen|kuendigen|abo)(\/|$)/;

/**
 * Zusatz-CSS des Shops (Sprint G6), auf .shop begrenzt – noch einmal geprüft, nie auf Kasse,
 * Zahlung, Bestellstatus und Widerruf. null, wenn keins gilt.
 */
export async function customCssFor(front: Front): Promise<string | null> {
  const css = front.theme.advanced.customCss;
  if (!css) return null;
  const path = ((await headers()).get("x-shop-path") ?? "/").split("?")[0]!;
  if (PLAIN_PATHS.test(path)) return null;
  const result = sanitizeCustomCss(css, { scope: ".shop" });
  return result.ok ? result.css : null;
}

/** Absolute Basis-URL des Shops für Sitemap, Canonical und Schema.org */
export async function shopOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}${h.get("x-shop-base") ?? ""}`;
}

/** Canonical und hreflang einer Seite; heute nur Deutsch, weitere Sprachen kommen hier dazu */
export async function alternates(path: string): Promise<NonNullable<Metadata["alternates"]>> {
  const url = `${await shopOrigin()}${path}`;
  return { canonical: url, languages: { "de-DE": url, "x-default": url } };
}

/** Variablen aus app/layout.tsx (next/font) – für jede Schrift aus FONTS */
const FONT_VARS = {
  "Bricolage Grotesque": "var(--font-bricolage)",
  Fraunces: "var(--font-fraunces)",
  Inter: "var(--font-inter)",
  Geist: "var(--font-geist)",
  "Playfair Display": "var(--font-playfair)",
  Nunito: "var(--font-nunito)",
  "Space Grotesk": "var(--font-space-grotesk)",
  "DM Sans": "var(--font-dm-sans)",
  Manrope: "var(--font-manrope)",
  "Work Sans": "var(--font-work-sans)",
  Outfit: "var(--font-outfit)",
  Archivo: "var(--font-archivo)",
  Sora: "var(--font-sora)",
  Syne: "var(--font-syne)",
  "Josefin Sans": "var(--font-josefin)",
  Lora: "var(--font-lora)",
  "EB Garamond": "var(--font-garamond)",
  "Source Serif 4": "var(--font-source-serif)",
} as const satisfies Record<FontName, string>;

/** Name der hochgeladenen Schrift in @font-face (eigener Name, kollidiert mit keiner Systemschrift) */
const CUSTOM_FAMILY = "wws-eigene-schrift";

function fontStack(choice: FontChoice | null, fallback: FontName): string {
  const family = choice === CUSTOM_FONT ? `"${CUSTOM_FAMILY}"` : FONT_VARS[choice ?? fallback];
  return `${family}, ui-sans-serif, system-ui, sans-serif`;
}

/** @font-face der hochgeladenen Schrift – vom eigenen Server (CSP font-src 'self') */
export function customFontCss(front: Front): string | null {
  const font = front.theme.advanced.customFont;
  const used =
    front.theme.advanced.headingFont === CUSTOM_FONT ||
    front.theme.advanced.bodyFont === CUSTOM_FONT;
  if (!font || !used) return null;
  // Der Pfad ist beim Lesen geprüft (resolveAdvanced: nur tenants/<id>/fonts/<name>.woff2)
  return `@font-face{font-family:"${CUSTOM_FAMILY}";src:url("/media/${font.path}") format("woff2");font-display:swap;font-weight:100 900;}`;
}

/** CSS-Variablen des Themes für den äußeren Shop-Container */
export function themeStyle(front: Front): Record<string, string> {
  const { theme } = front;
  const a = theme.advanced;
  const pair = FONT_PAIRS[theme.fontPair];
  const radius = RADII[theme.radius];
  const scale = a.spacingScale ?? SPACINGS[theme.spacing].scale;
  const style: Record<string, string> = {
    "--color-brand": theme.brandColor,
    "--color-brand-contrast": readableOn(theme.brandColor),
    "--color-focus": theme.brandColor,
    "--shop-surface": theme.surfaceColor,
    "--shop-on-surface": readableOn(theme.surfaceColor),
    "--font-display": fontStack(a.headingFont, pair.heading),
    "--font-sans": fontStack(a.bodyFont, pair.body),
    "--radius-card": radius.card,
    "--radius-control": radius.control,
    "--radius-button": radius.button,
    // Abstand zwischen den Abschnitten der Startseite (normal 3,5 rem)
    "--shop-gap": `${Math.round(3.5 * scale * 1000) / 1000}rem`,
    // Theme v3 (G4) – neutrale Werte ergeben das bisherige Template
    "--shop-type-scale": String(TYPE_SCALES[a.typeScale].scale),
    "--shop-heading-weight": String(HEADING_WEIGHTS[a.headingWeight].weight),
    "--shop-heading-tracking": TRACKINGS[a.headingTracking].em,
    "--shop-heading-case": a.headingUppercase ? "uppercase" : "none",
    "--shop-button-case": a.button.uppercase ? "uppercase" : "none",
    "--shop-button-shadow": a.button.shadow ? "0 6px 16px -6px rgb(0 0 0 / 0.35)" : "none",
    "--shop-card-shadow": CARD_SHADOWS[a.card.shadow].css,
    "--shop-card-border": a.card.border ? "1px solid var(--color-border)" : "0 solid transparent",
    "--shop-tile-aspect": TILE_ASPECTS[a.tileAspect].ratio,
  };
  const c = a.colors;
  if (c.background) style["--color-bg"] = c.background;
  if (c.card) {
    style["--color-surface"] = c.card;
    style["--color-surface-2"] = c.card;
  }
  if (c.text) style["--color-text"] = c.text;
  if (c.muted) style["--color-muted"] = c.muted;
  if (c.border) style["--color-border"] = c.border;
  if (c.header) {
    style["--shop-header"] = c.header;
    style["--shop-on-header"] = readableOn(c.header);
  }
  if (c.footer) {
    style["--shop-footer"] = c.footer;
    style["--shop-on-footer"] = readableOn(c.footer);
  }
  return style;
}

/** Merkmale am Shop-Container für Varianten, die nicht nur ein Wert sind (globals.css) */
export function themeAttributes(front: Front): Record<string, string> {
  const a = front.theme.advanced;
  return {
    "data-button": a.button.style,
    "data-logo": a.header.logo,
    "data-hero-height": a.hero.height,
    "data-hero-align": a.hero.align,
    ...(a.headingWeight !== DEFAULT_ADVANCED.headingWeight ||
    a.headingTracking !== DEFAULT_ADVANCED.headingTracking ||
    a.headingUppercase
      ? { "data-type": "" }
      : {}),
    ...(a.colors.header ? { "data-header-color": "" } : {}),
    ...(a.colors.footer ? { "data-footer-color": "" } : {}),
  };
}

/** Lieferzeit fürs Inland (erste Zone mit DE, sonst die erste Zone) */
export function deliveryTime(front: Front): string | null {
  const zone = front.zones.find((z) => z.countries.includes("DE")) ?? front.zones[0];
  return zone?.deliveryTime ?? null;
}
