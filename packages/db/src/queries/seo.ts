import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { contentPath, plainText } from "../content-rules.js";
import { categories, productImages, products } from "../schema/catalog.js";
import { contentPages } from "../schema/content.js";
import { shops } from "../schema/tenant.js";
import {
  autoDescription,
  cleanFaq,
  cleanSiteVerification,
  countWords,
  SEO_LIMITS,
  type SeoEntry,
  type SeoFaqItem,
  type SeoKind,
  type SiteVerification,
} from "../seo-rules.js";
import { resolveTheme } from "../theme.js";
import { membersOnlyProduct } from "./storefront.js";

/** In Unterabfragen ausgeschrieben – sonst liest Postgres "id" als Spalte der Bildtabelle */
/** So viel Text reicht für „Hauptkeyword im Text“ */
const TEXT_CHARS = 20_000;

const PRODUCT_ID = sql.raw('"products"."id"');

/*
 * SEO-Bereich: alle Seiten des Shops mit Titel, Beschreibung und dem, was die Prüfung braucht
 * (seo-rules.ts). Nur veröffentlichte Seiten und aktive Artikel – Entwürfe sieht Google nicht.
 */

export interface SeoOverview {
  shopId: string;
  shopName: string;
  shopSlug: string;
  live: boolean;
  searchIndexing: boolean;
  /** KI-Crawler dürfen lesen (robots.txt) */
  aiCrawlers: boolean;
  /** Bestätigungs-Tags je Plattform (nur gültige Codes) */
  siteVerification: SiteVerification;
  entries: SeoEntry[];
}

/** Bilder im Text (Markdown oder HTML): ohne Alt-Text bzw. mit zu langem */
function bodyImages(body: string): { missing: number; long: number } {
  let missing = 0;
  let long = 0;
  for (const m of body.matchAll(/!\[([^\]]*)\]\([^)]*\)/g)) {
    const alt = (m[1] ?? "").trim();
    if (!alt) missing++;
    else if (alt.length > SEO_LIMITS.altChars) long++;
  }
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const alt = /\balt\s*=\s*"([^"]*)"/i.exec(m[0])?.[1]?.trim() ?? "";
    if (!alt) missing++;
    else if (alt.length > SEO_LIMITS.altChars) long++;
  }
  return { missing, long };
}

export async function seoOverview(tx: Tx): Promise<SeoOverview | null> {
  const [shop] = await tx
    .select({
      id: shops.id,
      name: shops.name,
      slug: shops.slug,
      status: shops.status,
      searchIndexing: shops.searchIndexing,
      aiCrawlers: shops.aiCrawlers,
      siteVerification: shops.siteVerification,
      seoTitle: shops.seoTitle,
      seoDescription: shops.seoDescription,
      seoKeyword: shops.seoKeyword,
      seoFaq: shops.seoFaq,
      themeSettings: shops.themeSettings,
    })
    .from(shops)
    .limit(1);
  if (!shop) return null;
  const theme = resolveTheme(shop.themeSettings);
  const entries: SeoEntry[] = [
    {
      kind: "home",
      id: shop.id,
      name: theme.heroTitle || shop.name,
      path: "/",
      seoTitle: shop.seoTitle,
      seoDescription: shop.seoDescription,
      seoKeyword: shop.seoKeyword,
      faq: cleanFaq(shop.seoFaq),
      text: null,
      autoDescription: theme.heroText,
      words: null,
      imagesWithoutAlt: 0,
      longAlts: 0,
      noindex: null,
    },
  ];

  const cats = await tx
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      seoTitle: categories.seoTitle,
      seoDescription: categories.seoDescription,
      seoKeyword: categories.seoKeyword,
      seoFaq: categories.seoFaq,
      membersOnly: categories.membersOnly,
      intro: categories.intro,
      description: categories.description,
    })
    .from(categories)
    .orderBy(asc(categories.position), asc(categories.name));
  for (const c of cats)
    entries.push({
      kind: "category",
      id: c.id,
      name: c.name,
      path: `/kategorie/${c.slug}`,
      seoTitle: c.seoTitle,
      seoDescription: c.seoDescription,
      seoKeyword: c.seoKeyword,
      faq: cleanFaq(c.seoFaq),
      // Kategorietext (Sprint Q11): Einleitung und Text zählen für „Hauptkeyword im Text“
      text:
        c.intro || c.description
          ? plainText(`${c.intro}\n\n${c.description}`.trim(), TEXT_CHARS)
          : null,
      autoDescription: autoDescription(c.intro || plainText(c.description, 400)),
      // Keine Mindestlänge: die Seite trägt auch die Artikelliste
      words: null,
      imagesWithoutAlt: 0,
      longAlts: 0,
      noindex: c.membersOnly ? "nur für Mitglieder" : null,
    });

  const items = await tx
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      description: products.description,
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
      seoKeyword: products.seoKeyword,
      seoFaq: products.seoFaq,
      membersOnly: membersOnlyProduct,
      withoutAlt: sql<number>`(select count(*)::int from ${productImages} i
        where i.product_id = ${PRODUCT_ID} and btrim(i.alt) = '')`,
      longAlts: sql<number>`(select count(*)::int from ${productImages} i
        where i.product_id = ${PRODUCT_ID} and char_length(i.alt) > ${SEO_LIMITS.altChars})`,
    })
    .from(products)
    .where(eq(products.active, true))
    .orderBy(asc(products.title));
  for (const p of items)
    entries.push({
      kind: "product",
      id: p.id,
      name: p.title,
      path: `/produkt/${p.slug}`,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      seoKeyword: p.seoKeyword,
      faq: cleanFaq(p.seoFaq),
      text: plainText(p.description, TEXT_CHARS),
      autoDescription: autoDescription(p.description),
      words: countWords(p.description),
      imagesWithoutAlt: p.withoutAlt,
      longAlts: p.longAlts,
      noindex: p.membersOnly ? "nur für Mitglieder" : null,
    });

  const pages = await tx
    .select({
      id: contentPages.id,
      kind: contentPages.kind,
      title: contentPages.title,
      slug: contentPages.slug,
      body: contentPages.body,
      excerpt: contentPages.excerpt,
      seoTitle: contentPages.seoTitle,
      seoDescription: contentPages.seoDescription,
      seoKeyword: contentPages.seoKeyword,
      seoFaq: contentPages.seoFaq,
    })
    .from(contentPages)
    .where(eq(contentPages.status, "published"))
    .orderBy(asc(contentPages.kind), asc(contentPages.title));
  for (const p of pages) {
    // Landingpage aus Abschnitten (Phase W): Text steht in den Abschnitten, nicht im Feld
    const landing = p.kind === "page" && theme.templates.pages[p.id] !== undefined;
    const images = bodyImages(p.body);
    entries.push({
      kind: p.kind,
      id: p.id,
      name: p.title,
      path: contentPath(p.kind, p.slug),
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      seoKeyword: p.seoKeyword,
      faq: cleanFaq(p.seoFaq),
      text: landing ? null : plainText(p.body, TEXT_CHARS),
      autoDescription: p.excerpt,
      words: landing ? null : countWords(p.body),
      imagesWithoutAlt: images.missing,
      longAlts: images.long,
      noindex: null,
    });
  }

  return {
    shopId: shop.id,
    shopName: shop.name,
    shopSlug: shop.slug,
    live: shop.status === "live",
    searchIndexing: shop.searchIndexing,
    aiCrawlers: shop.aiCrawlers,
    siteVerification: cleanSiteVerification(shop.siteVerification),
    entries,
  };
}

/** Nur angegebene Felder ändern sich (Admin schickt alle, Claude oft nur einen Teil) */
export interface SeoFields {
  seoTitle?: string;
  seoDescription?: string;
  seoKeyword?: string;
  seoFaq?: SeoFaqItem[];
}

/** Eigenen Titel und eigene Beschreibung speichern; false = Seite gibt es nicht (mehr) */
export async function setSeoFields(
  tx: Tx,
  kind: SeoKind,
  id: string,
  fields: SeoFields,
): Promise<boolean> {
  const values = {
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
    ...(fields.seoFaq ? { seoFaq: cleanFaq(fields.seoFaq) } : {}),
    updatedAt: new Date(),
  };
  const rows =
    kind === "home"
      ? await tx.update(shops).set(values).where(eq(shops.id, id)).returning({ id: shops.id })
      : kind === "category"
        ? await tx
            .update(categories)
            .set(values)
            .where(eq(categories.id, id))
            .returning({ id: categories.id })
        : kind === "product"
          ? await tx
              .update(products)
              .set(values)
              .where(eq(products.id, id))
              .returning({ id: products.id })
          : await tx
              .update(contentPages)
              .set(values)
              .where(and(eq(contentPages.id, id), eq(contentPages.kind, kind)))
              .returning({ id: contentPages.id });
  return rows.length > 0;
}

/** KI-Crawler im robots.txt erlauben bzw. sperren (SEO-Bereich → KI-Suchmaschinen) */
export async function setAiCrawlers(tx: Tx, allowed: boolean): Promise<void> {
  await tx.update(shops).set({ aiCrawlers: allowed, updatedAt: new Date() });
}

/** Bestätigungs-Tags speichern: leere Codes fallen weg (Aufrufer prüft mit parseVerificationCode) */
export async function setSiteVerification(tx: Tx, codes: SiteVerification): Promise<void> {
  await tx
    .update(shops)
    .set({ siteVerification: cleanSiteVerification(codes), updatedAt: new Date() });
}
