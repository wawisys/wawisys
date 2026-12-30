import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  resolveFooter,
  resolveTopbar,
  type ShopFooter,
  type ShopFrame,
  type Topbar,
} from "../frame-rules.js";
import {
  orderItems,
  orders,
  products,
  shopFrames,
  shopPopular,
  variants,
} from "../schema/index.js";
import { cleanSearch, normalizeSearch } from "../storefront-search.js";
import { countStorefrontProducts, membersOnlyProduct } from "./storefront.js";

/* Rahmen des Shops und beliebte Suchen (Sprint Q8) */

export async function getShopFrame(tx: Tx): Promise<ShopFrame> {
  const [row] = await tx.select().from(shopFrames);
  return { topbar: resolveTopbar(row?.topbar), footer: resolveFooter(row?.footer) };
}

export async function saveShopFrame(
  tx: Tx,
  tenantId: string,
  part: { topbar: Topbar } | { footer: ShopFooter },
): Promise<void> {
  await tx
    .insert(shopFrames)
    .values({ tenantId, ...part })
    .onConflictDoUpdate({ target: shopFrames.tenantId, set: { ...part, updatedAt: new Date() } });
}

/** So lange zählt ein Aufruf; ältere Summen werden beim Zählen gelöscht */
export const POPULAR_DAYS = 60;
/** Ab so vielen Punkten gilt etwas als beliebt – ein einzelner Besucher prägt die Liste nicht */
const MIN_SCORE = 3;
/** Ein Kauf zählt so viel wie fünf Klicks */
const ORDER_WEIGHT = 5;
const LABEL_MAX = 40;

async function count(
  tx: Tx,
  row: { tenantId: string; kind: "search" | "product"; key: string; label: string },
) {
  await tx
    .insert(shopPopular)
    .values({ ...row, day: sql`current_date` })
    .onConflictDoUpdate({
      target: [shopPopular.tenantId, shopPopular.kind, shopPopular.key, shopPopular.day],
      set: { hits: sql`${shopPopular.hits} + 1`, label: row.label },
    });
  await tx.delete(shopPopular).where(sql`${shopPopular.day} < current_date - ${POPULAR_DAYS}::int`);
}

/** Suche zählen – nur, was öffentlich sichtbare Artikel findet. So steht nie Fremdes im Shop. */
export async function recordSearch(tx: Tx, tenantId: string, q: string): Promise<boolean> {
  const label = cleanSearch(q);
  const key = normalizeSearch(label);
  if (key.length < 3 || label.length > LABEL_MAX || label.includes("@")) return false;
  if ((await countStorefrontProducts(tx, { q: label })) === 0) return false;
  await count(tx, { tenantId, kind: "search", key, label });
  return true;
}

/** Aufruf eines Artikels aus dem Shop heraus zählen */
export async function recordProductClick(
  tx: Tx,
  tenantId: string,
  productId: string,
): Promise<void> {
  await count(tx, { tenantId, kind: "product", key: productId, label: "" });
}

export interface PopularLink {
  label: string;
  /** Pfad im Shop ohne Shop-Präfix */
  href: string;
}

const shorten = (title: string) =>
  title.length <= LABEL_MAX ? title : `${title.slice(0, LABEL_MAX - 1).trimEnd()}…`;

export const searchHref = (term: string) => `/suche?q=${encodeURIComponent(term)}`;

/** Meistgesuchtes, Angeklicktes und Gekauftes der letzten 60 Tage, Beliebtestes zuerst */
export async function popularLinks(tx: Tx, limit: number): Promise<PopularLink[]> {
  const total = sql<number>`sum(${shopPopular.hits})::int`;
  const recent = sql`${shopPopular.day} >= current_date - ${POPULAR_DAYS}::int`;
  const searches = await tx
    .select({
      label: sql<string>`(array_agg(${shopPopular.label} order by ${shopPopular.day} desc))[1]`,
      score: total,
    })
    .from(shopPopular)
    .where(and(eq(shopPopular.kind, "search"), recent))
    .groupBy(shopPopular.key)
    .having(sql`sum(${shopPopular.hits}) >= ${MIN_SCORE}`)
    .orderBy(sql`sum(${shopPopular.hits}) desc`, shopPopular.key)
    .limit(limit * 2);

  const clicks = sql`coalesce((select sum(p.hits) from ${shopPopular} p
    where p.kind = 'product' and p.key = ${sql.raw('"products"."id"')}::text
      and p.day >= current_date - ${POPULAR_DAYS}::int), 0)`;
  const sold = sql`coalesce((select count(distinct o.id) from ${orderItems} oi
    join ${orders} o on o.id = oi.order_id
    join ${variants} v on v.id = oi.variant_id
    where v.product_id = ${sql.raw('"products"."id"')} and o.status in ('paid', 'shipped')
      and not o.test and o.paid_at >= now() - make_interval(days => ${POPULAR_DAYS}::int)), 0)`;
  const score = sql<number>`(${clicks} + ${sold} * ${ORDER_WEIGHT}::int)::int`;
  const items = await tx
    .select({ title: products.title, slug: products.slug, score })
    .from(products)
    .where(
      and(eq(products.active, true), sql`not ${membersOnlyProduct}`, sql`${score} >= ${MIN_SCORE}`),
    )
    .orderBy(sql`${score} desc`, products.title)
    .limit(limit);

  const ranked = [
    ...searches.map((s) => ({ ...s, slug: null })),
    ...items.map((p) => ({ label: shorten(p.title), score: p.score, slug: p.slug })),
  ].sort((a, b) => b.score - a.score);
  const out: PopularLink[] = [];
  for (const entry of ranked) {
    if (out.length >= limit) break;
    // Das Sortiment ändert sich: nur Suchen, die heute noch etwas finden
    if (entry.slug === null && (await countStorefrontProducts(tx, { q: entry.label })) === 0)
      continue;
    out.push({
      label: entry.label,
      href: entry.slug === null ? searchHref(entry.label) : `/produkt/${entry.slug}`,
    });
  }
  return out;
}
