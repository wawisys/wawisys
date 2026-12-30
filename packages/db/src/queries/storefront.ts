import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  UNLIMITED_STOCK,
  type OptionValues,
  type ProductOption,
  type VariantContent,
} from "../catalog-rules.js";
import {
  categories,
  companyProfiles,
  productImages,
  products,
  shops,
  stockLevels,
  variants,
} from "../schema/index.js";
import {
  escapeLike,
  normalizeSearch,
  SEARCH_REPLACEMENTS,
  searchTerms,
} from "../storefront-search.js";
import { setStockSql } from "./sets.js";

/*
 * Lesen für die Storefront (Sprint C1). Läuft im Tenant-Kontext des Shops (withTenant mit der
 * Tenant-ID aus der Host-Auflösung) und zeigt nur aktive Artikel. Artikel und Kategorien „nur für
 * Mitglieder“ (S8) erscheinen nur mit `member` – nie in der Sitemap.
 */

export interface StoredImageRef {
  basePath: string;
  widths: number[];
  alt: string;
  width: number;
  height: number;
}

export async function getShopFront(tx: Tx, shopId: string) {
  const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId));
  const [company] = await tx.select().from(companyProfiles);
  return shop ? { shop, company: company ?? null } : null;
}

/**
 * Spalte des äußeren Artikels in Unterabfragen. Ausdrücklich mit Tabellennamen: Liest die äußere
 * Abfrage nur aus einer Tabelle, schreibt drizzle `"id"` ohne Präfix – in der Unterabfrage wäre
 * das dann die ID der inneren Tabelle.
 */
const PRODUCT_ID = sql.raw('"products"."id"');

/**
 * Artikel ist „nur für Mitglieder“ (S8): selbst oder über seine Kategorie. Spalten mit
 * Tabellennamen aus demselben Grund wie PRODUCT_ID.
 */
export const membersOnlyProduct = sql<boolean>`(${sql.raw('"products"."members_only"')}
  or exists (select 1 from ${categories} mc
    where mc.id = ${sql.raw('"products"."category_id"')} and mc.members_only))`;

/** Erstes Bild eines Artikels (Position, dann Alter) als JSON */
const coverImage = (offset = 0) => sql<StoredImageRef | null>`(
  select json_build_object('basePath', i.base_path, 'widths', i.widths, 'alt', i.alt, 'width', i.width, 'height', i.height)
  from ${productImages} i where i.product_id = ${PRODUCT_ID}
  order by i.position, i.created_at limit 1 offset ${offset})`;

/**
 * Bestand der Variante v; Artikel ohne Versand (S8) haben kein Lager und sind immer lieferbar,
 * Sets (J) so oft, wie ihre Inhalte reichen
 */
const variantStock = sql`case when ${sql.raw('"products"."delivery"')} = 'none' then ${UNLIMITED_STOCK}
  when ${sql.raw('"products"."is_set"')} then ${setStockSql(sql`v.id`)}
  else coalesce((select s.on_hand from ${stockLevels} s where s.variant_id = v.id), 0) end`;

export interface StorefrontCategory {
  id: string;
  name: string;
  slug: string;
  productCount: number;
  cover: StoredImageRef | null;
}

/** Kategorien mit mindestens einem aktiven Artikel; ohne `member` ohne die für Mitglieder */
export async function listStorefrontCategories(
  tx: Tx,
  member = false,
): Promise<StorefrontCategory[]> {
  const visible = member ? undefined : sql`not ${membersOnlyProduct}`;
  const rows = await tx
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      productCount: sql<number>`count(${products.id})::int`,
      cover: sql<StoredImageRef | null>`(
        select json_build_object('basePath', i.base_path, 'widths', i.widths, 'alt', i.alt, 'width', i.width, 'height', i.height)
        from ${productImages} i join ${products} p2 on p2.id = i.product_id
        where p2.category_id = ${categories.id} and p2.active
          and (${sql.raw(String(member))} or not p2.members_only)
        order by p2.created_at desc, i.position limit 1)`,
    })
    .from(categories)
    .innerJoin(
      products,
      and(eq(products.categoryId, categories.id), eq(products.active, true), visible),
    )
    .groupBy(categories.id)
    .orderBy(asc(categories.position), asc(categories.name));
  return rows;
}

export async function getStorefrontCategory(tx: Tx, slug: string) {
  const [row] = await tx.select().from(categories).where(eq(categories.slug, slug));
  return row ?? null;
}

export type StorefrontSort = "neu" | "preis-auf" | "preis-ab" | "name";

export interface StorefrontFilter {
  categoryId?: string | undefined;
  /** Optionsname → erlaubte Werte, z. B. { Größe: ["M", "L"] } */
  options?: Record<string, string[]>;
  inStockOnly?: boolean;
  /** Höchstpreis in Cent */
  maxPrice?: number | undefined;
  /** Suchtext: jedes Wort muss in Titel, Kategorie, SKU (Anfang) oder EAN vorkommen */
  q?: string | undefined;
  sort?: StorefrontSort;
  limit?: number;
  /** Übersprungene Artikel (Blättern) */
  offset?: number;
  /** Besucher ist Mitglied (S8): auch Artikel „nur für Mitglieder“ */
  member?: boolean;
  /** Nur diese Artikel, in dieser Reihenfolge (Abschnitt „Artikel-Auswahl“, Phase W) */
  ids?: string[];
}

export interface StorefrontProductCard {
  id: string;
  slug: string;
  title: string;
  minPrice: number;
  maxPrice: number;
  /** Inhalt der günstigsten Variante für den Grundpreis (KI Automat Sprint 1); null = keiner */
  content: VariantContent | null;
  /** Preise netto (B2B-Gruppe mit Nettopreisen, C12) – setzt die Storefront */
  net?: boolean;
  inStock: boolean;
  /** Bewertungen (Phase R): nur, wenn sie eingeschaltet sind und es welche gibt */
  rating: { average: number; count: number } | null;
  cover: StoredImageRef | null;
  hover: StoredImageRef | null;
  createdAt: Date;
}

/** Spalte wie normalizeSearch() vereinheitlicht */
const normalized = (column: SQL) =>
  SEARCH_REPLACEMENTS.reduce(
    (value, [from, to]) => sql`replace(${value}, ${from}, ${to})`,
    sql`lower(${column})`,
  );

/** Suche: eine Bedingung je Wort */
function searchConditions(q: string | undefined): SQL[] {
  return searchTerms(q ?? "").map((term) => {
    const part = `%${escapeLike(normalizeSearch(term))}%`;
    return sql`(${normalized(sql.raw('"products"."title"'))} like ${part}
      or exists (select 1 from ${categories} sc
        where sc.id = ${sql.raw('"products"."category_id"')} and ${normalized(sql`sc.name`)} like ${part})
      or exists (select 1 from ${variants} sv where sv.product_id = ${PRODUCT_ID}
        and (sv.sku ilike ${`${escapeLike(term)}%`} or sv.ean = ${term})))`;
  });
}

/** Bedingungen für Liste und Anzahl – beide müssen dieselben Artikel meinen */
function productConditions(filter: StorefrontFilter): SQL[] {
  const variantConditions: SQL[] = [sql`v.product_id = ${PRODUCT_ID}`];
  for (const [name, values] of Object.entries(filter.options ?? {})) {
    if (values.length === 0) continue;
    variantConditions.push(
      sql`v.option_values ->> ${name} in (${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )})`,
    );
  }
  if (filter.inStockOnly) variantConditions.push(sql`${variantStock} > 0`);
  if (filter.maxPrice !== undefined)
    variantConditions.push(sql`v.price_gross <= ${filter.maxPrice}`);
  const matching = sql`exists (select 1 from ${variants} v where ${sql.join(variantConditions, sql` and `)})`;

  const conditions: SQL[] = [eq(products.active, true), matching, ...searchConditions(filter.q)];
  if (filter.categoryId) conditions.push(eq(products.categoryId, filter.categoryId));
  if (filter.ids) conditions.push(inArray(products.id, filter.ids));
  if (!filter.member) conditions.push(sql`not ${membersOnlyProduct}`);
  return conditions;
}

/** Anzahl der Artikel zu einem Filter, ohne limit und offset */
export async function countStorefrontProducts(
  tx: Tx,
  filter: StorefrontFilter = {},
): Promise<number> {
  if (filter.ids?.length === 0) return 0;
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(and(...productConditions(filter)));
  return row?.count ?? 0;
}

/**
 * Artikelkacheln. Ein Artikel erscheint, wenn mindestens eine seiner Varianten alle Filter
 * erfüllt (Optionswerte, Verfügbarkeit, Preis).
 */
export async function listStorefrontProducts(
  tx: Tx,
  filter: StorefrontFilter = {},
): Promise<StorefrontProductCard[]> {
  if (filter.ids?.length === 0) return [];

  const minPrice = sql<number>`(select min(v.price_gross) from ${variants} v where v.product_id = ${PRODUCT_ID})`;
  const order = {
    neu: [desc(products.createdAt)],
    "preis-auf": [asc(minPrice), asc(products.title)],
    "preis-ab": [desc(minPrice), asc(products.title)],
    name: [asc(products.title)],
  }[filter.sort ?? "neu"];

  const rows = await tx
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      minPrice,
      maxPrice: sql<number>`(select max(v.price_gross) from ${variants} v where v.product_id = ${PRODUCT_ID})`,
      // Grundpreis zum „ab“-Preis: Inhalt der günstigsten Variante (nur wenn sie einen hat)
      content: sql<VariantContent | null>`(select case when v.content_amount is null then null
        else json_build_object('amount', v.content_amount, 'unit', v.content_unit) end
        from ${variants} v where v.product_id = ${PRODUCT_ID}
        order by v.price_gross, v.position limit 1)`,
      inStock: sql<boolean>`exists (select 1 from ${variants} v where v.product_id = ${PRODUCT_ID} and ${variantStock} > 0)`,
      rating: sql<{ average: number; count: number } | null>`(
        select json_build_object('average', round(avg(r.rating)::numeric, 1)::float, 'count', count(*))
        from reviews r where r.product_id = ${PRODUCT_ID} and r.status = 'published'
          and (select s.enabled from review_settings s) is true
        having count(*) > 0)`,
      cover: coverImage(0),
      hover: coverImage(1),
      createdAt: products.createdAt,
    })
    .from(products)
    .where(and(...productConditions(filter)))
    // Zuletzt nach ID: Bei gleichem Datum, Preis oder Titel bliebe die Reihenfolge sonst offen,
    // und beim Blättern kämen Artikel doppelt oder gar nicht
    .orderBy(...order, asc(products.id))
    .limit(filter.limit ?? 120)
    .offset(filter.offset ?? 0);
  if (!filter.ids) return rows;
  const position = new Map(filter.ids.map((id, i) => [id, i]));
  return rows.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
}

export interface Facets {
  options: ProductOption[];
  maxPrice: number;
}

/** Filterwerte: Optionswerte aktiver Artikel (einer Kategorie bzw. Suche) und der höchste Preis */
export async function storefrontFacets(
  tx: Tx,
  categoryId?: string,
  member = false,
  q?: string,
): Promise<Facets> {
  const rows = await tx
    .select({
      options: products.options,
      maxPrice: sql<number>`(select max(v.price_gross) from ${variants} v where v.product_id = ${PRODUCT_ID})`,
    })
    .from(products)
    .where(
      and(
        eq(products.active, true),
        categoryId ? eq(products.categoryId, categoryId) : undefined,
        member ? undefined : sql`not ${membersOnlyProduct}`,
        ...searchConditions(q),
      ),
    );
  const options: ProductOption[] = [];
  let maxPrice = 0;
  for (const row of rows) {
    maxPrice = Math.max(maxPrice, row.maxPrice ?? 0);
    for (const option of row.options) {
      let target = options.find((o) => o.name === option.name);
      if (!target) options.push((target = { name: option.name, values: [] }));
      for (const value of option.values)
        if (!target.values.includes(value)) target.values.push(value);
    }
  }
  return { options, maxPrice };
}

export interface StorefrontVariant {
  id: string;
  sku: string;
  ean: string | null;
  optionValues: OptionValues;
  priceGross: number;
  taxRate: number;
  stock: number;
  /** Inhalt für den Grundpreis (KI Automat Sprint 1) */
  contentAmount: number | null;
  contentUnit: string | null;
}

export async function getStorefrontProduct(
  tx: Tx,
  slug: string,
  /** Auch inaktive Artikel – nur für die Vorschau aus dem Admin */
  inactive = false,
) {
  const [product] = await tx
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      description: products.description,
      brand: products.brand,
      /** SEO-Bereich: eigener Titel und eigene Meta-Beschreibung */
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
      /** GEO: häufige Fragen, sichtbar und als FAQPage */
      seoFaq: products.seoFaq,
      /** Restbestand: vom KI Automat gesenkt (Hinweis mit Tiefstpreis) */
      remnantReducedAt: products.remnantReducedAt,
      options: products.options,
      categoryName: categories.name,
      categorySlug: categories.slug,
      subscriptionOnly: products.subscriptionOnly,
      box: products.box,
      /** Set (J): Bestand aus den Inhalten, die Seite zeigt sie */
      isSet: products.isSet,
      assembled: products.assembled,
      delivery: products.delivery,
      /** Nur für Mitglieder (S8) – die Seite sperrt dann für andere */
      membersOnly: membersOnlyProduct,
      /** MHD im Shop zeigen (M3) */
      showBestBefore: products.showBestBefore,
      /** Art des Datums (KI Automat Sprint 1): „Mindestens haltbar bis“ oder „Zu verbrauchen bis“ */
      expiryType: products.expiryType,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(eq(products.slug, slug), inactive ? undefined : eq(products.active, true)));
  if (!product) return null;
  const variantRows: StorefrontVariant[] = await tx
    .select({
      id: variants.id,
      sku: variants.sku,
      ean: variants.ean,
      optionValues: variants.optionValues,
      priceGross: variants.priceGross,
      taxRate: variants.taxRate,
      contentAmount: variants.contentAmount,
      contentUnit: variants.contentUnit,
      stock: product.isSet
        ? setStockSql(sql`${variants.id}`)
        : sql<number>`coalesce(${stockLevels.onHand}, 0)`,
    })
    .from(variants)
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(eq(variants.productId, product.id))
    .orderBy(asc(variants.position));
  const images = await tx
    .select({
      id: productImages.id,
      basePath: productImages.basePath,
      widths: productImages.widths,
      alt: productImages.alt,
      width: productImages.width,
      height: productImages.height,
      variantId: productImages.variantId,
    })
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(asc(productImages.position), asc(productImages.createdAt));
  // Ohne Versand (S8): kein Lager, immer lieferbar
  if (product.delivery === "none") for (const v of variantRows) v.stock = UNLIMITED_STOCK;
  return { ...product, variants: variantRows, images };
}

export async function listSitemap(tx: Tx) {
  const productRows = await tx
    .select({ slug: products.slug, updatedAt: products.updatedAt })
    .from(products)
    .where(and(eq(products.active, true), sql`not ${membersOnlyProduct}`));
  const categoryRows = await listStorefrontCategories(tx);
  return { products: productRows, categories: categoryRows.map((c) => c.slug) };
}
