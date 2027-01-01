import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  PROMOTION_MAX_PRODUCTS,
  PROMOTION_MAX_SELECTION,
  PROMOTION_SELECTION_TITLE,
  PROMOTION_TITLE_MAX,
  type PromotionSkip,
} from "../sale-rules.js";
import { slugify } from "../slug.js";
import { categories, products, salePromotionProducts, salePromotions } from "../schema/index.js";
import { SaleError, saleActiveSql } from "./sales.js";
import { setStockSql } from "./sets.js";

/*
 * Rabattaktion (Sprint M20, Len 01.01.): ein befristeter Rabatt auf eine Kategorie, eine Marke oder
 * ausgewählte Artikel. Die Artikel stehen beim Anlegen fest – neue bleiben außen vor. Beim Start
 * bekommt jeder Artikel seinen eigenen Rabatt (product_sales); Banner und Mail werben einmal für
 * alle und führen zur Aktionsseite. Alle Funktionen erwarten withTenant.
 */

export type PromotionScope =
  | { by: "category"; categoryId: string }
  | { by: "brand"; brand: string }
  | { by: "selection"; productIds: string[] };

/** Artikel einer Aktion mit der Variante, die für Banner und Prüfung stehen kann */
export interface PromotionProduct {
  productId: string;
  variantId: string;
  title: string;
  stock: number;
  hasImage: boolean;
}

export interface PromotionSelection {
  included: PromotionProduct[];
  skipped: Partial<Record<PromotionSkip, number>>;
}

/** Bestand aller Varianten des Artikels `p`, wie im Shop (Sets, Artikel ohne Versand) */
const stockSql = sql`coalesce((select sum(case
    when p.delivery = 'none' then 1
    when p.is_set then ${setStockSql(sql`v.id`)}
    else greatest(coalesce((select s.on_hand from stock_levels s where s.variant_id = v.id), 0), 0) end)
  from variants v where v.product_id = p.id), 0)::int`;

/**
 * Artikel, die schon in einem offenen oder laufenden Angebot des Automaten stecken – auch über eine
 * geplante Rabattaktion – oder gerade einen befristeten Rabatt haben. `exceptRunId` = der eigene Lauf.
 */
export async function offeredProducts(
  tx: Tx,
  automationId: string,
  exceptRunId: string | null = null,
): Promise<Set<string>> {
  const other = exceptRunId ? sql`and r.id <> ${exceptRunId}` : sql``;
  const rows = await tx.execute<{ id: string }>(sql`
    select v.product_id as id from automation_runs r
      left join stock_batches b on b.id = r.batch_id
      join variants v on v.id = coalesce(b.variant_id, r.variant_id)
      where r.automation_id = ${automationId} and r.promotion_id is null ${other}
        and r.status in ('prepared', 'awaiting_approval', 'approved', 'live')
    union
    select pp.product_id from automation_runs r
      join sale_promotion_products pp on pp.promotion_id = r.promotion_id
      where r.automation_id = ${automationId} ${other}
        and r.status in ('prepared', 'awaiting_approval', 'approved')
    union
    select s.product_id from product_sales s where ${saleActiveSql("s")}`);
  return new Set(rows.map((r) => r.id));
}

/** Artikel prüfen: wer kommt in die Aktion, wer warum nicht */
async function classify(tx: Tx, where: SQL, offered: Set<string>): Promise<PromotionSelection> {
  const rows = await tx.execute<{
    id: string;
    title: string;
    variant_id: string | null;
    active: boolean;
    members: boolean;
    subscription: boolean;
    stock: number;
    has_image: boolean;
  }>(sql`
    select p.id, p.title, p.active,
      (select v.id from variants v where v.product_id = p.id
        order by v.position, v.id limit 1) as variant_id,
      (p.members_only or exists (select 1 from categories c
        where c.id = p.category_id and c.members_only)) as members,
      (p.subscription_only or p.box is not null) as subscription,
      ${stockSql} as stock,
      exists (select 1 from product_images i where i.product_id = p.id) as has_image
    from products p where ${where}
    order by p.title, p.id`);
  const included: PromotionProduct[] = [];
  const skipped: PromotionSelection["skipped"] = {};
  for (const r of rows) {
    const reason: PromotionSkip | null = !r.active
      ? "inactive"
      : r.members
        ? "members"
        : r.subscription
          ? "subscription"
          : offered.has(r.id)
            ? "offered"
            : Number(r.stock) <= 0 || !r.variant_id
              ? "stock"
              : null;
    if (reason) skipped[reason] = (skipped[reason] ?? 0) + 1;
    else
      included.push({
        productId: r.id,
        variantId: r.variant_id!,
        title: r.title,
        stock: Number(r.stock),
        hasImage: r.has_image,
      });
  }
  return { included, skipped };
}

const idList = (ids: string[]) =>
  sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );

/** Artikel für eine neue Aktion heraussuchen; Kategorie und Marke = alle aktiven Artikel */
export async function selectPromotion(
  tx: Tx,
  automationId: string,
  scope: PromotionScope,
): Promise<PromotionSelection & { title: string }> {
  let title: string;
  let where: SQL;
  if (scope.by === "category") {
    const [category] = await tx
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.id, scope.categoryId));
    if (!category) throw new SaleError("Kategorie nicht gefunden.");
    title = category.name;
    where = sql`p.category_id = ${scope.categoryId} and p.active`;
  } else if (scope.by === "brand") {
    title = scope.brand.trim();
    if (!title) throw new SaleError("Bitte eine Marke wählen.");
    where = sql`trim(p.brand) = ${title} and p.active`;
  } else {
    const ids = [...new Set(scope.productIds)];
    if (ids.length === 0) throw new SaleError("Bitte zuerst Artikel auswählen.");
    if (ids.length > PROMOTION_MAX_SELECTION)
      throw new SaleError(`Höchstens ${PROMOTION_MAX_SELECTION} ausgewählte Artikel je Aktion.`);
    title = PROMOTION_SELECTION_TITLE;
    where = sql`p.id in (${idList(ids)})`;
  }
  const selection = await classify(tx, where, await offeredProducts(tx, automationId));
  if (selection.included.length > PROMOTION_MAX_PRODUCTS)
    throw new SaleError(
      `Höchstens ${PROMOTION_MAX_PRODUCTS.toLocaleString("de-DE")} Artikel je Aktion.`,
    );
  return { ...selection, title: title.slice(0, PROMOTION_TITLE_MAX) };
}

/** Artikel für Bannerbild und Prüfung der Shopseite: mit Bild, dann mit dem meisten Bestand */
export function promotionLead<T extends Pick<PromotionProduct, "hasImage" | "stock">>(
  list: T[],
): T | null {
  return (
    [...list].sort((a, b) => Number(b.hasImage) - Number(a.hasImage) || b.stock - a.stock)[0] ??
    null
  );
}

/** Aktion mit ihren Artikeln anlegen; gleiche Namen bekommen „-2“, „-3“ … an die Adresse */
export async function createPromotion(
  tx: Tx,
  tenantId: string,
  input: {
    title: string;
    scope: PromotionScope["by"];
    productIds: string[];
    userId: string | null;
  },
): Promise<{ id: string; slug: string }> {
  const base = slugify(input.title) || "aktion";
  let row: { id: string; slug: string } | undefined;
  for (let n = 1; !row; n++) {
    [row] = await tx
      .insert(salePromotions)
      .values({
        tenantId,
        slug: n === 1 ? base : `${base}-${n}`,
        title: input.title,
        scope: input.scope,
        createdBy: input.userId,
      })
      .onConflictDoNothing({ target: [salePromotions.tenantId, salePromotions.slug] })
      .returning({ id: salePromotions.id, slug: salePromotions.slug });
  }
  await tx
    .insert(salePromotionProducts)
    .values(input.productIds.map((productId) => ({ tenantId, promotionId: row.id, productId })));
  return row;
}

/** Artikel einer Aktion zum Start: gesperrt und noch einmal geprüft */
export async function lockPromotion(
  tx: Tx,
  automationId: string,
  runId: string,
  promotionId: string,
): Promise<PromotionSelection> {
  await tx
    .select({ id: products.id })
    .from(products)
    .innerJoin(salePromotionProducts, eq(salePromotionProducts.productId, products.id))
    .where(eq(salePromotionProducts.promotionId, promotionId))
    .orderBy(asc(products.id))
    .for("update", { of: products });
  return classify(
    tx,
    sql`p.id in (select pp.product_id from sale_promotion_products pp
      where pp.promotion_id = ${promotionId})`,
    await offeredProducts(tx, automationId, runId),
  );
}

/** Kaufbare Artikel einer laufenden Aktion (Ersatz, wenn der Artikel fürs Banner ausfällt) */
export async function runningPromotionProducts(
  tx: Tx,
  promotionId: string,
  now = new Date(),
): Promise<PromotionProduct[]> {
  const { included } = await classify(
    tx,
    sql`exists (select 1 from product_sales s where s.product_id = p.id
      and s.promotion_id = ${promotionId} and ${saleActiveSql("s", now)})`,
    new Set(),
  );
  return included;
}

/** Stand der Aktionen für ihre Banner: Adresse, Artikel im Shop, gibt es noch Bestand? */
export async function promotionStates(
  tx: Tx,
  promotionIds: string[],
): Promise<Map<string, { slug: string; articles: number; inStock: boolean }>> {
  if (promotionIds.length === 0) return new Map();
  const rows = await tx.execute<{
    id: string;
    slug: string;
    articles: number;
    in_stock: boolean | null;
  }>(sql`
    select pr.id, pr.slug, count(p.id)::int as articles, bool_or(${stockSql} > 0) as in_stock
    from sale_promotions pr
    left join product_sales s on s.promotion_id = pr.id and ${saleActiveSql("s")}
    left join products p on p.id = s.product_id and p.active and not p.members_only
      and not exists (select 1 from categories c where c.id = p.category_id and c.members_only)
    where pr.id in (${idList(promotionIds)})
    group by pr.id, pr.slug`);
  return new Map(
    rows.map((r) => [
      r.id,
      { slug: r.slug, articles: Number(r.articles), inStock: r.in_stock === true },
    ]),
  );
}

export interface PromotionPage {
  id: string;
  slug: string;
  title: string;
  percent: number;
  /** Letzter Angebotstag (JJJJ-MM-TT) */
  endsOn: string;
  active: boolean;
}

/** Aktionsseite im Shop; null = gibt es nicht oder noch nicht gestartet */
export async function promotionPage(
  tx: Tx,
  slug: string,
  now = new Date(),
): Promise<PromotionPage | null> {
  const [row] = await tx.execute<{
    id: string;
    slug: string;
    title: string;
    percent: number;
    ends_on: string;
    active: boolean;
  }>(sql`
    select pr.id, pr.slug, pr.title, s.percent, s.ends_on::text as ends_on,
      ${saleActiveSql("s", now)} as active
    from sale_promotions pr join product_sales s on s.promotion_id = pr.id
    where pr.slug = ${slug} and s.starts_at <= ${now.toISOString()}::timestamptz
    order by active desc limit 1`);
  return row
    ? {
        id: row.id,
        slug: row.slug,
        title: row.title,
        percent: Number(row.percent),
        endsOn: row.ends_on,
        active: row.active,
      }
    : null;
}

/** Marken mit der Zahl ihrer aktiven Artikel (Auswahl beim Anlegen einer Aktion) */
export async function listBrands(tx: Tx): Promise<{ name: string; products: number }[]> {
  const name = sql<string>`trim(${products.brand})`;
  return tx
    .select({ name, products: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.active, true), sql`trim(${products.brand}) <> ''`))
    .groupBy(name)
    .orderBy(name);
}

/** Zahl der aktiven Artikel je Kategorie */
export async function activeProductsByCategory(tx: Tx): Promise<Map<string, number>> {
  const rows = await tx
    .select({ id: products.categoryId, n: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.active, true), sql`${products.categoryId} is not null`))
    .groupBy(products.categoryId);
  return new Map(rows.map((r) => [r.id!, r.n]));
}

/** Titel der ausgewählten Artikel (Formular nach dem Ankreuzen in der Artikelliste) */
export async function productTitles(
  tx: Tx,
  ids: string[],
): Promise<{ id: string; title: string }[]> {
  if (ids.length === 0) return [];
  return tx
    .select({ id: products.id, title: products.title })
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.title), asc(products.id));
}
