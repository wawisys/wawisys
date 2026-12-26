import { sql } from "drizzle-orm";
import { variantLabel, type OptionValues, type ProductOption } from "../catalog-rules.js";
import type { Tx } from "../client.js";
import type { Period } from "../datev.js";
import {
  changePercent,
  marginPercent,
  previousPeriod,
  sumMargin,
  type MarginTotals,
} from "../margin-rules.js";

/*
 * Marge, Rohertrag und Lagerwert (Einkauf ausbauen). Regeln in margin-rules.ts; der Einkaufspreis
 * je Bestellposition steht seit Migration 0114 in `order_items.unit_cost` (Trigger beim Kauf).
 * Alle Funktionen erwarten withTenant.
 */

export interface MarginArticle {
  key: string;
  variantId: string | null;
  sku: string;
  title: string;
  /** verkauft abzüglich zurückgeschickt */
  quantity: number;
  revenue: number;
  costedRevenue: number;
  cost: number;
  profit: number;
  margin: number | null;
  /** Stück ohne bekannten EK */
  missingQuantity: number;
  /** EK mindestens teilweise nachträglich geschätzt */
  estimated: boolean;
}

export interface MarginReport {
  period: Period;
  totals: MarginTotals & { orders: number; estimated: boolean };
  previous: MarginTotals & { orders: number };
  change: { revenue: number | null; profit: number | null };
  /** Artikel nach Rohertrag, höchster zuerst (nur mit EK) */
  articles: MarginArticle[];
  /** verkaufte Artikel ohne EK, meiste Stück zuerst */
  missing: MarginArticle[];
}

interface ArticleRow extends Record<string, unknown> {
  key: string;
  variant_id: string | null;
  sku: string;
  title: string;
  quantity: number;
  revenue: number;
  costed_revenue: number;
  cost: number;
  missing_quantity: number;
  estimated: boolean;
}

async function articleRows(
  tx: Tx,
  period: Period,
  includeTest: boolean,
): Promise<{ rows: ArticleRow[]; orders: number }> {
  const test = includeTest ? sql`true` : sql`not o.test`;
  const range = sql`(o.paid_at at time zone 'Europe/Berlin')::date between ${period.from}::date and ${period.to}::date`;
  const rows = await tx.execute<ArticleRow>(sql`
    with items as (
      select i.id, i.variant_id, i.sku, i.title, i.quantity, i.tax_rate, i.unit_cost,
        i.cost_estimated, (i.line_total - i.discount - i.tax_amount) as net
      from order_items i
      join orders o on o.id = i.order_id
      where o.status in ('paid', 'shipped') and ${test} and ${range}
    ),
    returned as (
      select ri.order_item_id,
        sum(ri.quantity)::int as quantity,
        coalesce(sum(ri.quantity) filter (where ri.restock), 0)::int as restocked,
        coalesce(sum(ri.amount) filter (where r.refund_status <> 'none'), 0)::int as amount
      from order_return_items ri
      join order_returns r on r.id = ri.return_id
      where ri.order_item_id in (select id from items)
      group by ri.order_item_id
    ),
    lines as (
      select it.*,
        it.quantity - coalesce(rt.quantity, 0) as kept,
        it.net - round(coalesce(rt.amount, 0) * 100.0 / (100 + it.tax_rate))::int as revenue,
        it.unit_cost * (it.quantity - coalesce(rt.restocked, 0)) as cost
      from items it left join returned rt on rt.order_item_id = it.id
    )
    select coalesce(variant_id::text, 'sku:' || sku) as key,
      (array_agg(variant_id))[1] as variant_id,
      max(sku) as sku,
      max(title) as title,
      sum(kept)::int as quantity,
      sum(revenue)::int as revenue,
      coalesce(sum(revenue) filter (where unit_cost is not null), 0)::int as costed_revenue,
      coalesce(sum(cost) filter (where unit_cost is not null), 0)::int as cost,
      coalesce(sum(kept) filter (where unit_cost is null), 0)::int as missing_quantity,
      bool_or(cost_estimated) as estimated
    from lines
    group by 1
  `);
  const [count] = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from orders o
    where o.status in ('paid', 'shipped') and ${test} and ${range}
  `);
  return { rows: [...rows], orders: count?.n ?? 0 };
}

function toArticle(r: ArticleRow): MarginArticle {
  const profit = r.costed_revenue - r.cost;
  return {
    key: r.key,
    variantId: r.variant_id,
    sku: r.sku,
    title: r.title,
    quantity: r.quantity,
    revenue: r.revenue,
    costedRevenue: r.costed_revenue,
    cost: r.cost,
    profit,
    margin: marginPercent(profit, r.costed_revenue),
    missingQuantity: r.missing_quantity,
    estimated: r.estimated,
  };
}

function totalsOf(rows: ArticleRow[]): MarginTotals {
  // Eine Zeile je Artikel ist zwei Teilzeilen wert: mit und ohne EK
  return sumMargin(
    rows.flatMap((r) => [
      { revenue: r.costed_revenue, cost: r.cost },
      { revenue: r.revenue - r.costed_revenue, cost: null },
    ]),
  );
}

/**
 * Umsatz netto, Wareneinsatz und Rohertrag der bezahlten bzw. versendeten Bestellungen im
 * Zeitraum (nach Zahlungstag, Berliner Zeit), Vergleich zum gleich langen Zeitraum davor.
 */
export async function marginReport(
  tx: Tx,
  period: Period,
  options: { includeTest: boolean },
): Promise<MarginReport> {
  const now = await articleRows(tx, period, options.includeTest);
  const before = await articleRows(tx, previousPeriod(period), options.includeTest);
  const totals = totalsOf(now.rows);
  const previous = totalsOf(before.rows);
  const articles = now.rows.map(toArticle);
  return {
    period,
    totals: { ...totals, orders: now.orders, estimated: now.rows.some((r) => r.estimated) },
    previous: { ...previous, orders: before.orders },
    change: {
      revenue: changePercent(totals.revenue, previous.revenue),
      profit: changePercent(totals.profit, previous.profit),
    },
    articles: articles
      .filter((a) => a.costedRevenue !== 0 || a.cost !== 0)
      .sort((a, b) => b.profit - a.profit),
    missing: articles
      .filter((a) => a.missingQuantity > 0)
      .sort((a, b) => b.missingQuantity - a.missingQuantity),
  };
}

// ------------------------------------------------------------------ Lagerwert

export interface StockValueRow {
  variantId: string;
  sku: string;
  title: string;
  warehouse: string;
  quantity: number;
  /** EK netto je Stück, der am Stichtag galt; null = unbekannt */
  unitCost: number | null;
  value: number | null;
  /** Stichtag vor dem Anfang der Preishistorie: EK aus Wareneingang oder frühestem Preis */
  estimated: boolean;
}

export interface StockValueReport {
  day: string;
  rows: StockValueRow[];
  total: number;
  quantity: number;
  /** Positionen ohne EK (nicht im Wert enthalten) */
  missing: number;
  /** Positionen mit geschätztem EK */
  estimated: number;
}

/**
 * Lagerwert zum Stichtag: Bestand je Artikel und Lager am Ende des Tages (Berliner Zeit), aus dem
 * Lagerjournal zurückgerechnet – auch nicht verkaufbare Lager und abgelaufene Chargen zählen,
 * denn die Ware liegt da. Bewertet mit dem Einkaufspreis netto, der am Ende des Stichtags galt
 * (`variant_unit_cost_at`, Preishistorie seit Migration 0120).
 */
export async function stockValueReport(tx: Tx, day: string): Promise<StockValueReport> {
  const rows = await tx.execute<{
    variant_id: string;
    sku: string;
    title: string;
    option_values: OptionValues;
    options: ProductOption[];
    warehouse: string;
    quantity: number;
    unit_cost: number | null;
    estimated: boolean | null;
  }>(sql`
    with stock as (
      select m.variant_id, v.sku, p.title,
        v.option_values, p.options,
        w.name as warehouse, w.position,
        sum(m.quantity)::int as quantity
      from stock_movements m
      join variants v on v.id = m.variant_id
      join products p on p.id = v.product_id
      join warehouses w on w.id = m.warehouse_id
      where (m.created_at at time zone 'Europe/Berlin')::date <= ${day}::date
      group by m.variant_id, v.sku, p.title, v.option_values, p.options, w.name, w.position
      having sum(m.quantity) <> 0
    )
    select s.*, c.cost as unit_cost, c.estimated
    from stock s
    cross join lateral variant_unit_cost_at(
      s.variant_id, ((${day}::date + 1)::timestamp at time zone 'Europe/Berlin')
    ) c
    order by s.position, s.warehouse, s.sku
  `);
  let total = 0;
  let quantity = 0;
  let missing = 0;
  let estimated = 0;
  const mapped = [...rows].map((r) => {
    const value = r.unit_cost === null ? null : r.unit_cost * r.quantity;
    quantity += r.quantity;
    if (value === null) missing += 1;
    else total += value;
    const guessed = value !== null && Boolean(r.estimated);
    if (guessed) estimated += 1;
    const label = r.options?.length ? variantLabel(r.option_values ?? {}, r.options) : "";
    return {
      variantId: r.variant_id,
      sku: r.sku,
      title: label ? `${r.title} (${label})` : r.title,
      warehouse: r.warehouse,
      quantity: r.quantity,
      unitCost: r.unit_cost,
      value,
      estimated: guessed,
    };
  });
  return { day, rows: mapped, total, quantity, missing, estimated };
}
