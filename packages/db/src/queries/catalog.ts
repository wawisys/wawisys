import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Tx } from "../client.js";
import { assertCanAddProduct } from "./limits.js";
import type { OptionValues, ProductOption, VariantContent } from "../catalog-rules.js";
import {
  categories,
  productImages,
  products,
  redirects,
  restockAlerts,
  variants,
  wishlistItems,
} from "../schema/index.js";
import { saveRedirect } from "./imports.js";
import { assertNotInSet } from "./sets.js";
import { PRODUCT_SLUG_MAX, slugify } from "../slug.js";
import { normalizedCode } from "../search-sql.js";
import { MIN_CODE_LENGTH, normalizeCode } from "../storefront-search.js";
import { enqueueEvent } from "./webhooks.js";

/*
 * Artikel, Varianten, Kategorien. Alle Funktionen erwarten eine Transaktion aus withTenant –
 * RLS beschränkt sie auf den aktiven Tenant, tenant_id wird beim Einfügen gesetzt.
 */

export type Category = typeof categories.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Variant = typeof variants.$inferSelect;

/** Freien Slug finden: „shirt“, „shirt-2“, „shirt-3“, … */
async function uniqueSlug(
  base: string,
  taken: (slug: string) => Promise<boolean>,
  fallback: string,
): Promise<string> {
  const root = slugify(base, PRODUCT_SLUG_MAX) || fallback;
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root.slice(0, PRODUCT_SLUG_MAX - 5).replace(/-+$/, "")}-${n}`;
    if (!(await taken(slug))) return slug;
  }
}

// ---------------------------------------------------------------- Kategorien

export async function listCategories(tx: Tx): Promise<Category[]> {
  return tx.select().from(categories).orderBy(asc(categories.position), asc(categories.name));
}

export async function createCategory(tx: Tx, tenantId: string, name: string): Promise<Category> {
  const slug = await uniqueSlug(
    name,
    async (s) => (await tx.select().from(categories).where(eq(categories.slug, s))).length > 0,
    "kategorie",
  );
  const [row] = await tx.insert(categories).values({ tenantId, name, slug }).returning();
  return row!;
}

export async function renameCategory(tx: Tx, id: string, name: string): Promise<void> {
  await tx.update(categories).set({ name }).where(eq(categories.id, id));
}

/** Artikel der Kategorie bleiben erhalten und sind danach ohne Kategorie. */
/** Kategorie „nur für Mitglieder“ (S8): gilt für alle Artikel darin */
export async function setCategoryMembersOnly(
  tx: Tx,
  id: string,
  membersOnly: boolean,
): Promise<void> {
  await tx
    .update(categories)
    .set({ membersOnly, updatedAt: new Date() })
    .where(eq(categories.id, id));
}

export async function getCategory(tx: Tx, id: string): Promise<Category | null> {
  const [row] = await tx.select().from(categories).where(eq(categories.id, id));
  return row ?? null;
}

/**
 * Kategorietext setzen (Sprint Q11): nur angegebene Felder ändern sich, leer = kein Text.
 * Längen prüft der Aufrufer (Zod); hier werden nur Zeilenenden vereinheitlicht.
 */
export async function setCategoryTexts(
  tx: Tx,
  id: string,
  texts: {
    name?: string | undefined;
    intro?: string | undefined;
    description?: string | undefined;
  },
): Promise<Category | null> {
  const set: Partial<typeof categories.$inferInsert> = { updatedAt: new Date() };
  if (texts.name !== undefined) set.name = texts.name.trim();
  if (texts.intro !== undefined) set.intro = texts.intro.replace(/\s+/g, " ").trim();
  if (texts.description !== undefined)
    set.description = texts.description.replace(/\r\n?/g, "\n").trim();
  const [row] = await tx.update(categories).set(set).where(eq(categories.id, id)).returning();
  return row ?? null;
}

export async function deleteCategory(tx: Tx, id: string): Promise<void> {
  await tx.delete(categories).where(eq(categories.id, id));
}

// ---------------------------------------------------------------- Artikel

export interface ProductFilter {
  q?: string | undefined;
  status?: "active" | "inactive" | undefined;
  /** Kategorie-ID oder "none" für Artikel ohne Kategorie */
  categoryId?: string | undefined;
  /** "saved" = am häufigsten gemerkt zuerst (Merkliste, C13); sonst zuletzt geändert */
  sort?: "saved" | undefined;
}

export interface ProductListItem {
  id: string;
  title: string;
  active: boolean;
  /** So oft im Shop gemerkt (Merkliste, C13) – Gäste und Konten, nur die Anzahl */
  saved: number;
  /** So viele warten auf die Mail „Wieder da“ (C15), nur die Anzahl */
  waiting: number;
  /** Nur im Abo erhältlich (Sprint S1) */
  subscriptionOnly: boolean;
  /** Set (Phase J): Bestand aus den Inhalten */
  isSet: boolean;
  /** Vorproduziert (Fertigung) */
  assembled: boolean;
  categoryName: string | null;
  variantCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  /** SKU der ersten Variante (bei mehreren: Vorschau in der Liste) */
  firstSku: string | null;
  /** Titelbild (erstes Bild) für die Vorschau, sonst null */
  coverImage: { basePath: string; widths: number[] } | null;
  updatedAt: Date;
}

/** Bedingungen der Artikelliste (Suche in Titel, SKU, EAN und Herstellernummer, Status, Kategorie). */
function productConditions(filter: ProductFilter): SQL[] {
  const conditions: SQL[] = [];
  const q = filter.q?.trim();
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      or(
        ilike(products.title, pattern),
        sql`exists (select 1 from ${variants} v where v.product_id = ${products.id}
          and (v.sku ilike ${pattern} or v.ean ilike ${pattern}))`,
        ...(normalizeCode(q).length >= MIN_CODE_LENGTH
          ? [
              sql`exists (select 1 from unnest(${products.partNumbers}) n
                where ${normalizedCode(sql`n`)} like ${`%${normalizeCode(q)}%`})`,
            ]
          : []),
      )!,
    );
  }
  if (filter.status === "active") conditions.push(eq(products.active, true));
  if (filter.status === "inactive") conditions.push(eq(products.active, false));
  if (filter.categoryId === "none") conditions.push(isNull(products.categoryId));
  else if (filter.categoryId) conditions.push(eq(products.categoryId, filter.categoryId));
  return conditions;
}

/** Artikelliste mit Suche in Titel, SKU und EAN. */
export async function listProducts(
  tx: Tx,
  filter: ProductFilter = {},
  page: { limit?: number; offset?: number } = {},
): Promise<ProductListItem[]> {
  const conditions = productConditions(filter);
  const saved = sql<number>`(select count(*)::int from ${wishlistItems} w where w.product_id = ${products.id})`;
  const rows = await tx
    .select({
      id: products.id,
      title: products.title,
      active: products.active,
      saved,
      waiting: sql<number>`(select count(*)::int from ${restockAlerts} ra
        join ${variants} rv on rv.id = ra.variant_id
        where rv.product_id = ${products.id} and ra.confirmed_at is not null and ra.notified_at is null)`,
      subscriptionOnly: products.subscriptionOnly,
      isSet: products.isSet,
      assembled: products.assembled,
      categoryName: categories.name,
      updatedAt: products.updatedAt,
      variantCount: sql<number>`count(${variants.id})::int`,
      minPrice: sql<number | null>`min(${variants.priceGross})`,
      maxPrice: sql<number | null>`max(${variants.priceGross})`,
      firstSku: sql<string | null>`(array_agg(${variants.sku} order by ${variants.position}))[1]`,
      coverImage: sql<{ basePath: string; widths: number[] } | null>`(
        select json_build_object('basePath', i.base_path, 'widths', i.widths)
        from ${productImages} i where i.product_id = ${products.id}
        order by i.position, i.created_at limit 1)`,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(variants, eq(variants.productId, products.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .groupBy(products.id, categories.name)
    .orderBy(
      ...(filter.sort === "saved"
        ? [desc(saved), desc(products.updatedAt)]
        : [desc(products.updatedAt)]),
      // Gleiches Änderungsdatum (Import, API): ohne festen Zweitschlüssel springen Artikel beim Blättern
      asc(products.id),
    )
    .limit(page.limit ?? 1000)
    .offset(page.offset ?? 0);
  return rows;
}

export interface ProductWithVariants extends Product {
  variants: Variant[];
}

export async function getProduct(tx: Tx, id: string): Promise<ProductWithVariants | null> {
  const [product] = await tx.select().from(products).where(eq(products.id, id));
  if (!product) return null;
  const rows = await tx
    .select()
    .from(variants)
    .where(eq(variants.productId, id))
    .orderBy(asc(variants.position));
  return { ...product, variants: rows };
}

export interface VariantInput {
  /** Bestehende Variante behalten (Bestand und Bestellungen hängen später an der ID) */
  id?: string | undefined;
  optionValues: OptionValues;
  sku: string;
  ean: string | null;
  priceGross: number;
  taxRate: number;
  /** Versandgewicht in Gramm; undefined = unverändert lassen (z. B. Importe ohne Gewicht) */
  weight?: number | null | undefined;
  /** Inhalt für den Grundpreis (KI Automat Sprint 1); undefined = unverändert lassen */
  content?: VariantContent | null | undefined;
}

export interface ProductInput {
  id?: string | undefined;
  /**
   * Gewünschte Adresse. Beim Anlegen leer = aus dem Titel; beim Ändern leer = bleibt, sonst zieht
   * der Artikel um und die alte Adresse leitet weiter.
   */
  slug?: string | null | undefined;
  /** Beim Anlegen: vergebene Adresse ist ein Fehler, statt eine Nummer anzuhängen */
  slugExact?: boolean | undefined;
  title: string;
  description: string;
  /** Marke, SEO-Titel, Meta-Beschreibung und Hauptkeyword; undefined = unverändert (z. B. Formular, CSV) */
  brand?: string | undefined;
  /** Herstellernummern, Gerätemodelle und Suchwörter; undefined = unverändert */
  partNumbers?: string[] | undefined;
  fitsModels?: string[] | undefined;
  searchKeywords?: string | undefined;
  seoTitle?: string | undefined;
  seoDescription?: string | undefined;
  seoKeyword?: string | undefined;
  categoryId: string | null;
  active: boolean;
  options: ProductOption[];
  variants: VariantInput[];
}

/** Die gewünschte Adresse gehört schon einem anderen Artikel */
export class SlugTakenError extends Error {
  constructor(readonly slug: string) {
    super(`Die Adresse „${slug}“ gehört schon zu einem anderen Artikel.`);
  }
}

async function slugTaken(tx: Tx, slug: string): Promise<boolean> {
  const rows = await tx.select({ id: products.id }).from(products).where(eq(products.slug, slug));
  return rows.length > 0;
}

/** Artikel zieht um: alte Adresse leitet weiter, frühere Weiterleitungen zeigen direkt aufs Ziel */
async function moveProduct(tx: Tx, tenantId: string, id: string, wanted: string): Promise<void> {
  const slug = slugify(wanted, PRODUCT_SLUG_MAX);
  const [current] = await tx
    .select({ slug: products.slug })
    .from(products)
    .where(eq(products.id, id));
  if (!current || !slug || slug === current.slug) return;
  if (await slugTaken(tx, slug)) throw new SlugTakenError(slug);
  await tx.update(products).set({ slug }).where(eq(products.id, id));
  const from = `/produkt/${current.slug}`;
  const to = `/produkt/${slug}`;
  // Zurück zur früheren Adresse: Deren Weiterleitung würde sonst auf sich selbst zeigen
  await tx.delete(redirects).where(eq(redirects.fromPath, to));
  await tx.update(redirects).set({ toPath: to }).where(eq(redirects.toPath, from));
  await saveRedirect(tx, tenantId, { fromPath: from, toPath: to, source: "artikel" });
}

/**
 * Artikel samt Varianten speichern. Varianten mit ID werden aktualisiert, ohne ID neu angelegt,
 * fehlende gelöscht. Der Slug entsteht beim Anlegen aus dem Titel und bleibt danach stabil
 * (Shop-URLs ändern sich nicht, wenn der Titel geändert wird) – außer, input.slug nennt einen neuen.
 */
export async function saveProduct(tx: Tx, tenantId: string, input: ProductInput): Promise<string> {
  let productId = input.id;
  const fields = {
    title: input.title,
    description: input.description,
    categoryId: input.categoryId,
    active: input.active,
    options: input.options,
    ...(input.brand !== undefined ? { brand: input.brand } : {}),
    ...(input.partNumbers !== undefined ? { partNumbers: input.partNumbers } : {}),
    ...(input.fitsModels !== undefined ? { fitsModels: input.fitsModels } : {}),
    ...(input.searchKeywords !== undefined ? { searchKeywords: input.searchKeywords } : {}),
    ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
    ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
    ...(input.seoKeyword !== undefined ? { seoKeyword: input.seoKeyword } : {}),
  };
  if (productId) {
    // Sets dürfen seit J3 Varianten haben – jede mit eigenem Inhalt; neue sind leer (nicht
    // bestellbar), bis der Inhalt eingetragen ist
    const updated = await tx
      .update(products)
      .set(fields)
      .where(eq(products.id, productId))
      .returning({ id: products.id });
    if (updated.length === 0) throw new Error("Artikel nicht gefunden");
    if (input.slug) await moveProduct(tx, tenantId, productId, input.slug);
  } else {
    // Grenze des Tarifs (T2) – gilt für Admin, API, Claude und Importe
    await assertCanAddProduct(tx);
    const slug = await uniqueSlug(input.slug || input.title, (s) => slugTaken(tx, s), "artikel");
    if (input.slug && input.slugExact && slug !== slugify(input.slug, PRODUCT_SLUG_MAX))
      throw new SlugTakenError(input.slug);
    const [row] = await tx
      .insert(products)
      .values({ tenantId, slug, ...fields })
      .returning({ id: products.id });
    productId = row!.id;
  }

  const keepIds = input.variants.flatMap((v) => (v.id ? [v.id] : []));
  // Varianten, die in einem Set stecken, dürfen nicht wegfallen
  const dropped = await tx
    .select({ id: variants.id })
    .from(variants)
    .where(
      keepIds.length
        ? and(eq(variants.productId, productId), notInArray(variants.id, keepIds))
        : eq(variants.productId, productId),
    );
  await assertNotInSet(
    tx,
    dropped.map((d) => d.id),
    "Eine entfernte Variante",
  );
  await tx
    .delete(variants)
    .where(
      keepIds.length
        ? and(eq(variants.productId, productId), notInArray(variants.id, keepIds))
        : eq(variants.productId, productId),
    );

  // Erst alle SKUs der behaltenen Varianten freimachen, damit Tauschen (A↔B) nicht am
  // eindeutigen Index scheitert.
  if (keepIds.length) {
    await tx
      .update(variants)
      .set({ sku: sql`'~' || ${variants.id}::text` })
      .where(and(eq(variants.productId, productId), inArray(variants.id, keepIds)));
  }

  for (const [position, v] of input.variants.entries()) {
    const values = {
      optionValues: v.optionValues,
      sku: v.sku,
      ean: v.ean,
      priceGross: v.priceGross,
      taxRate: v.taxRate,
      position,
      ...(v.weight !== undefined ? { weight: v.weight } : {}),
      ...(v.content !== undefined
        ? { contentAmount: v.content?.amount ?? null, contentUnit: v.content?.unit ?? null }
        : {}),
    };
    if (v.id) {
      const updated = await tx
        .update(variants)
        .set(values)
        .where(and(eq(variants.id, v.id), eq(variants.productId, productId)))
        .returning({ id: variants.id });
      if (updated.length === 0) throw new Error("Variante gehört nicht zu diesem Artikel");
    } else {
      await tx.insert(variants).values({ tenantId, productId, ...values });
    }
  }
  await enqueueEvent(tx, tenantId, "product.updated", {
    product_id: productId,
    created: !input.id,
    skus: input.variants.map((v) => v.sku),
  });
  return productId;
}

export async function setProductActive(tx: Tx, id: string, active: boolean): Promise<void> {
  await tx.update(products).set({ active }).where(eq(products.id, id));
}

/** Höchstens so viele Artikel je Auswahl (eine Liste zeigt bis zu 1000) */
export const BULK_PRODUCT_IDS_MAX = 1000;

/**
 * Viele Artikel auf einmal aktiv oder inaktiv setzen: die ausgewählten (ids) oder alle Treffer
 * eines Filters der Artikelliste. Gibt die Zahl der geänderten Artikel zurück.
 */
export async function setProductsActive(
  tx: Tx,
  target: { ids: string[] } | { filter: ProductFilter },
  active: boolean,
): Promise<number> {
  const where =
    "ids" in target
      ? target.ids.length > 0
        ? inArray(products.id, target.ids.slice(0, BULK_PRODUCT_IDS_MAX))
        : null
      : and(...productConditions(target.filter), sql`true`);
  if (!where) return 0;
  const rows = await tx
    .update(products)
    .set({ active })
    .where(and(where, ne(products.active, active)))
    .returning({ id: products.id });
  return rows.length;
}

export async function deleteProduct(tx: Tx, id: string): Promise<void> {
  const own = await tx.select({ id: variants.id }).from(variants).where(eq(variants.productId, id));
  await assertNotInSet(
    tx,
    own.map((v) => v.id),
    "Der Artikel",
  );
  const [deleted] = await tx
    .delete(products)
    .where(eq(products.id, id))
    .returning({ tenantId: products.tenantId });
  if (deleted) await enqueueEvent(tx, deleted.tenantId, "product.deleted", { product_id: id });
}

/** SKUs, die schon bei anderen Artikeln vergeben sind (für eine verständliche Fehlermeldung). */
export async function findTakenSkus(
  tx: Tx,
  skus: string[],
  exceptProductId?: string,
): Promise<string[]> {
  if (skus.length === 0) return [];
  const rows = await tx
    .select({ sku: variants.sku })
    .from(variants)
    .where(
      exceptProductId
        ? and(inArray(variants.sku, skus), sql`${variants.productId} <> ${exceptProductId}`)
        : inArray(variants.sku, skus),
    );
  return rows.map((r) => r.sku);
}

/** Varianten zu SKUs (für Importe: aktualisieren statt doppelt anlegen). */
export async function findVariantsBySkus(
  tx: Tx,
  skus: string[],
): Promise<{ id: string; sku: string; productId: string }[]> {
  if (skus.length === 0) return [];
  return tx
    .select({ id: variants.id, sku: variants.sku, productId: variants.productId })
    .from(variants)
    .where(inArray(variants.sku, skus));
}

/** Kategorie per Name finden (ohne Groß-/Kleinschreibung) oder anlegen. */
export async function findOrCreateCategory(
  tx: Tx,
  tenantId: string,
  name: string,
): Promise<string> {
  const [existing] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(sql`lower(${categories.name}) = lower(${name})`)
    .limit(1);
  if (existing) return existing.id;
  return (await createCategory(tx, tenantId, name)).id;
}

export interface ProductPick {
  id: string;
  title: string;
  slug: string;
  active: boolean;
}

/**
 * Artikel für Auswahlfelder im Seiten-Editor (Phase W): Suche im Titel oder bestimmte IDs
 * (für die Namen bereits gewählter Artikel, in deren Reihenfolge).
 */
export async function pickProducts(
  tx: Tx,
  query: { q?: string; ids?: string[]; limit?: number },
): Promise<ProductPick[]> {
  const columns = {
    id: products.id,
    title: products.title,
    slug: products.slug,
    active: products.active,
  };
  if (query.ids) {
    if (query.ids.length === 0) return [];
    const rows = await tx.select(columns).from(products).where(inArray(products.id, query.ids));
    const position = new Map(query.ids.map((id, i) => [id, i]));
    return rows.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  }
  const q = query.q?.trim() ?? "";
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return tx
    .select(columns)
    .from(products)
    .where(q ? ilike(products.title, pattern) : undefined)
    .orderBy(desc(products.active), asc(products.title))
    .limit(query.limit ?? 20);
}
