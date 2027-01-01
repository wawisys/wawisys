import { saleActiveSql, shopPriceSql } from "./sales.js";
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
  productVideos,
  products,
  shops,
  stockLevels,
  variants,
} from "../schema/index.js";
import {
  correctSearch,
  escapeLike,
  joinedTerms,
  MIN_CODE_LENGTH,
  normalizeCode,
  normalizeSearch,
  searchTerms,
} from "../storefront-search.js";
import { normalized, normalizedCode } from "../search-sql.js";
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

/** „treffer“ = beste Treffer zuerst, nur mit Suchtext (sonst wie „neu“) */
export type StorefrontSort = "treffer" | "neu" | "preis-auf" | "preis-ab" | "name";

export interface StorefrontFilter {
  categoryId?: string | undefined;
  /** Optionsname → erlaubte Werte, z. B. { Größe: ["M", "L"] } */
  options?: Record<string, string[]>;
  inStockOnly?: boolean;
  /** Höchstpreis in Cent */
  maxPrice?: number | undefined;
  /** Suchtext: jedes Wort muss passen (termCondition) */
  q?: string | undefined;
  sort?: StorefrontSort;
  limit?: number;
  /** Übersprungene Artikel (Blättern) */
  offset?: number;
  /** Besucher ist Mitglied (S8): auch Artikel „nur für Mitglieder“ */
  member?: boolean;
  /** Nur Artikel, die zu diesem Gerätemodell passen (genauer Wert aus fits_models) */
  model?: string | undefined;
  /** Nur diese Artikel, in dieser Reihenfolge (Abschnitt „Artikel-Auswahl“, Phase W) */
  ids?: string[];
  /** Nur Artikel, die gerade zu dieser Rabattaktion gehören (Aktionsseite, Sprint M20) */
  promotionId?: string | undefined;
}

export interface StorefrontProductCard {
  id: string;
  slug: string;
  title: string;
  minPrice: number;
  maxPrice: number;
  /**
   * Befristeter Rabatt (Sprint M19): Prozent und niedrigster Preis der letzten 30 Tage (PAngV § 11)
   * der günstigsten Variante; null = keiner
   */
  sale: { percent: number; reference: number } | null;
  /** Inhalt der günstigsten Variante für den Grundpreis (KI Automat Sprint 1); null = keiner */
  content: VariantContent | null;
  /** Preise netto (B2B-Gruppe mit Nettopreisen, C12) – setzt die Storefront */
  net?: boolean;
  /** Staffelpreise (C16): günstiger ab so vielen Stück – setzt die Storefront */
  tierFrom?: number;
  inStock: boolean;
  /** Bewertungen (Phase R): nur, wenn sie eingeschaltet sind und es welche gibt */
  rating: { average: number; count: number } | null;
  cover: StoredImageRef | null;
  hover: StoredImageRef | null;
  createdAt: Date;
}

const PRODUCT = {
  title: sql.raw('"products"."title"'),
  keywords: sql.raw(
    `("products"."brand" || ' ' || "products"."search_keywords" || ' ' || "products"."seo_keyword")`,
  ),
  partNumbers: sql.raw('"products"."part_numbers"'),
  fitsModels: sql.raw('"products"."fits_models"'),
  categoryId: sql.raw('"products"."category_id"'),
};

/** Ein Suchwort: Titel, Suchwörter, Kategorie, Herstellernummer, Gerätemodell, SKU oder EAN */
function termCondition(term: string): SQL {
  const part = `%${escapeLike(normalizeSearch(term))}%`;
  const code = normalizeCode(term);
  const options = [
    sql`${normalized(PRODUCT.title)} like ${part}`,
    sql`${normalized(PRODUCT.keywords)} like ${part}`,
    sql`exists (select 1 from ${categories} sc
      where sc.id = ${PRODUCT.categoryId} and ${normalized(sql`sc.name`)} like ${part})`,
    sql`exists (select 1 from ${variants} sv where sv.product_id = ${PRODUCT_ID}
      and (sv.sku ilike ${`${escapeLike(term)}%`} or sv.ean = ${term}))`,
  ];
  if (code.length >= 2)
    options.push(sql`exists (select 1 from unnest(${PRODUCT.fitsModels}) m
      where ${normalizedCode(sql`m`)} like ${`${code}%`})`);
  if (code.length >= MIN_CODE_LENGTH)
    options.push(sql`exists (select 1 from unnest(${PRODUCT.partNumbers}) n
      where ${normalizedCode(sql`n`)} like ${`%${code}%`})`);
  return sql`(${sql.join(options, sql` or `)})`;
}

/** Suche: jedes Wort muss passen; aufgeteilt getippte Nummern gelten auch zusammengesetzt */
function searchConditions(q: string | undefined): SQL[] {
  const terms = searchTerms(q ?? "");
  if (terms.length === 0) return [];
  const all = (list: string[]) => sql`(${sql.join(list.map(termCondition), sql` and `)})`;
  const joined = joinedTerms(terms);
  return [joined ? sql`(${all(terms)} or ${all(joined)})` : all(terms)];
}

/**
 * Rang eines Treffers, klein = besser: genau diese Nummer (Hersteller, SKU, EAN), Anfang einer
 * Nummer, genau dieses Gerätemodell, alle Wörter im Titel, übrige.
 */
function searchRank(q: string): SQL {
  const terms = searchTerms(q);
  const parts = joinedTerms(terms) ?? terms;
  const codes = [...new Set([...parts, terms.join(" ")].map(normalizeCode))].filter(
    (c) => c.length >= MIN_CODE_LENGTH,
  );
  const models = parts.map(normalizeCode).filter((c) => c.length >= 2);
  const list = (values: string[]) =>
    sql.join(
      values.map((v) => sql`${v}`),
      sql`, `,
    );
  const cases: SQL[] = [];
  if (codes.length > 0) {
    cases.push(sql`when exists (select 1 from unnest(${PRODUCT.partNumbers}) n
        where ${normalizedCode(sql`n`)} in (${list(codes)}))
      or exists (select 1 from ${variants} rv where rv.product_id = ${PRODUCT_ID}
        and (${normalizedCode(sql`rv.sku`)} in (${list(codes)}) or rv.ean in (${list(codes)}))) then 0`);
    cases.push(sql`when exists (select 1 from unnest(${PRODUCT.partNumbers}) n
        where ${sql.join(
          codes.map((c) => sql`${normalizedCode(sql`n`)} like ${`${c}%`}`),
          sql` or `,
        )}) then 1`);
  }
  if (models.length > 0)
    cases.push(sql`when exists (select 1 from unnest(${PRODUCT.fitsModels}) m
        where ${normalizedCode(sql`m`)} in (${list(models)})) then 2`);
  if (terms.length > 0)
    cases.push(
      sql`when ${sql.join(
        terms.map(
          (t) => sql`${normalized(PRODUCT.title)} like ${`%${escapeLike(normalizeSearch(t))}%`}`,
        ),
        sql` and `,
      )} then 3`,
    );
  return cases.length > 0 ? sql`case ${sql.join(cases, sql` `)} else 4 end` : sql`4`;
}

/** Hat der Artikel gerade einen Rabatt aus dieser Aktion? */
const inPromotion = (promotionId: string) =>
  sql`exists (select 1 from product_sales s where s.product_id = ${PRODUCT_ID}
    and s.promotion_id = ${promotionId} and ${saleActiveSql("s")})`;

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
    variantConditions.push(sql`${shopPriceSql("v")} <= ${filter.maxPrice}`);
  const matching = sql`exists (select 1 from ${variants} v where ${sql.join(variantConditions, sql` and `)})`;

  const conditions: SQL[] = [eq(products.active, true), matching, ...searchConditions(filter.q)];
  if (filter.categoryId) conditions.push(eq(products.categoryId, filter.categoryId));
  if (filter.model) conditions.push(sql`${filter.model} = any(${PRODUCT.fitsModels})`);
  if (filter.ids) conditions.push(inArray(products.id, filter.ids));
  if (filter.promotionId) conditions.push(inPromotion(filter.promotionId));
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

  // Preis im Shop: mit laufendem befristeten Rabatt (M19) der Rabattpreis
  const minPrice = sql<number>`(select min(${shopPriceSql("v")}) from ${variants} v where v.product_id = ${PRODUCT_ID})`;
  const order = {
    // Bei gleichem Rang der kürzere Name: „Filter Roborock S7“ vor „… S7 MaxV Ultra“
    treffer: [
      ...(filter.q ? [asc(searchRank(filter.q)), asc(sql`length(${products.title})`)] : []),
      desc(products.createdAt),
    ],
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
      maxPrice: sql<number>`(select max(${shopPriceSql("v")}) from ${variants} v where v.product_id = ${PRODUCT_ID})`,
      // Befristeter Rabatt (M19): Prozent und Tiefstpreis der 30 Tage der günstigsten Variante
      sale: sql<{ percent: number; reference: number } | null>`(
        select json_build_object('percent', s.percent, 'reference', sp.reference)
        from product_sale_prices sp join product_sales s on s.id = sp.sale_id
        where s.product_id = ${PRODUCT_ID} and ${saleActiveSql("s")}
        order by sp.price limit 1)`,
      // Grundpreis zum „ab“-Preis: Inhalt der günstigsten Variante (nur wenn sie einen hat)
      content: sql<VariantContent | null>`(select case when v.content_amount is null then null
        else json_build_object('amount', v.content_amount, 'unit', v.content_unit) end
        from ${variants} v where v.product_id = ${PRODUCT_ID}
        order by ${shopPriceSql("v")}, v.position limit 1)`,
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

/** Treffer im Vorschlagsfeld: Kachel und die Nummer oder das Modell, das zur Eingabe passt */
export interface SearchSuggestion extends StorefrontProductCard {
  match: string | null;
}

/** Vorschläge beim Tippen: beste Treffer zuerst */
export async function suggestStorefrontProducts(
  tx: Tx,
  q: string,
  options: { limit?: number; member?: boolean } = {},
): Promise<SearchSuggestion[]> {
  const cards = await listStorefrontProducts(tx, {
    q,
    sort: "treffer",
    limit: options.limit ?? 6,
    member: options.member ?? false,
  });
  if (cards.length === 0) return [];
  const rows = await tx
    .select({
      id: products.id,
      partNumbers: products.partNumbers,
      fitsModels: products.fitsModels,
    })
    .from(products)
    .where(
      inArray(
        products.id,
        cards.map((c) => c.id),
      ),
    );
  const numbers = new Map(rows.map((r) => [r.id, r]));
  const terms = searchTerms(q);
  const codes = (joinedTerms(terms) ?? terms).map(normalizeCode);
  return cards.map((card) => {
    const row = numbers.get(card.id);
    const hit = (values: string[] | undefined, min: number, inside: boolean) =>
      values?.find((value) => {
        const code = normalizeCode(value);
        return codes.some(
          (c) => c.length >= min && (inside ? code.includes(c) : code.startsWith(c)),
        );
      });
    return {
      ...card,
      match: hit(row?.partNumbers, MIN_CODE_LENGTH, true) ?? hit(row?.fitsModels, 2, false) ?? null,
    };
  });
}

/** Berichtigte Suche bei Tippfehlern („Aku Gardna“ → „Akku Gardena“); null = kein Vorschlag */
export async function correctStorefrontSearch(
  tx: Tx,
  q: string,
  member = false,
): Promise<string | null> {
  const rows = await tx.execute<{ word: string }>(sql`
    select w as word from (
      select w, count(*) as n
      from ${products}
      left join ${categories} on ${categories.id} = ${products.categoryId}
      cross join lateral regexp_split_to_table(
        concat_ws(' ', ${products.title}, ${products.brand}, ${products.searchKeywords}, ${categories.name}),
        '[[:space:]]+') w
      where ${products.active} and ${member ? sql`true` : sql`not ${membersOnlyProduct}`}
        and length(w) >= 3
      group by w
      order by n desc, w
      limit 5000
    ) words`);
  const corrected = correctSearch(
    q,
    rows.map((r) => r.word),
  );
  if (!corrected) return null;
  return (await countStorefrontProducts(tx, { q: corrected, member })) > 0 ? corrected : null;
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
  promotionId?: string,
): Promise<Facets> {
  const rows = await tx
    .select({
      options: products.options,
      maxPrice: sql<number>`(select max(${shopPriceSql("v")}) from ${variants} v where v.product_id = ${PRODUCT_ID})`,
    })
    .from(products)
    .where(
      and(
        eq(products.active, true),
        categoryId ? eq(products.categoryId, categoryId) : undefined,
        member ? undefined : sql`not ${membersOnlyProduct}`,
        promotionId ? inPromotion(promotionId) : undefined,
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

/** Kategorie und Gerätemodelle eines Artikels – daraus entstehen die Filter der Artikelliste */
export interface ListingTrait {
  category: { slug: string; name: string } | null;
  models: string[];
}

/** Merkmale aller Artikel zu einem Filter, in der Reihenfolge der Kategorien */
export async function listingTraits(
  tx: Tx,
  filter: StorefrontFilter = {},
): Promise<ListingTrait[]> {
  const rows = await tx
    .select({ slug: categories.slug, name: categories.name, models: products.fitsModels })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...productConditions(filter)))
    .orderBy(asc(categories.position), asc(categories.name), asc(products.id));
  return rows.map((r) => ({
    category: r.slug !== null && r.name !== null ? { slug: r.slug, name: r.name } : null,
    models: r.models,
  }));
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
      partNumbers: products.partNumbers,
      fitsModels: products.fitsModels,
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
      position: productImages.position,
    })
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(asc(productImages.position), asc(productImages.createdAt));
  // Videos der Galerie (Q10); `position` teilt sich die Reihe mit den Bildern
  const videos = await tx
    .select({
      id: productVideos.id,
      kind: productVideos.kind,
      externalId: productVideos.externalId,
      path: productVideos.path,
      title: productVideos.title,
      position: productVideos.position,
    })
    .from(productVideos)
    .where(eq(productVideos.productId, product.id))
    .orderBy(asc(productVideos.position), asc(productVideos.createdAt));
  // Ohne Versand (S8): kein Lager, immer lieferbar
  if (product.delivery === "none") for (const v of variantRows) v.stock = UNLIMITED_STOCK;
  return { ...product, variants: variantRows, images, videos };
}

export async function listSitemap(tx: Tx) {
  const productRows = await tx
    .select({ slug: products.slug, updatedAt: products.updatedAt })
    .from(products)
    .where(and(eq(products.active, true), sql`not ${membersOnlyProduct}`));
  const categoryRows = await listStorefrontCategories(tx);
  return { products: productRows, categories: categoryRows.map((c) => c.slug) };
}
