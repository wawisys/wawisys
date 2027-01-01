import { and, asc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { addDays } from "../batch-rules.js";
import { berlinHour } from "../automation-rules.js";
import { salePrice, saleReference } from "../sale-rules.js";
import { productSalePrices, productSales, products, variants } from "../schema/index.js";
import { lowestPrices } from "./prices.js";

/*
 * Befristeter Rabatt (Sprint M19). Angelegt wird er beim Livegang eines Laufs im KI Automat; die
 * Preise je Variante stehen ab dann fest. Aktiv ist er zwischen `starts_at` und `ends_at`, solange
 * `ended_at` leer ist – der normale Preis ändert sich nie. Alle Funktionen erwarten withTenant.
 */

export class SaleError extends Error {}

export interface SalePrice {
  price: number;
  /** Niedrigster Preis der letzten 30 Tage vor dem Start */
  reference: number;
}

export interface ActiveSale {
  id: string;
  productId: string;
  percent: number;
  /** Letzter Angebotstag (JJJJ-MM-TT) */
  endsOn: string;
  /** Preise je Variante */
  prices: Map<string, SalePrice>;
}

/** Bedingung „läuft gerade“ für die Tabelle product_sales unter dem Namen `alias` */
export function saleActiveSql(alias: string, at: Date | null = null) {
  const now = at ? sql`${at.toISOString()}::timestamptz` : sql`now()`;
  const a = sql.raw(alias);
  return sql`(${a}.ended_at is null and ${a}.starts_at <= ${now} and ${a}.ends_at > ${now})`;
}

/**
 * Rabattpreis einer Variante unter dem SQL-Namen `variant` (z. B. `v`), solange ein Rabatt läuft;
 * sonst null – für Kacheln, Sortierung und Filter im Shop
 */
export function salePriceSql(variant: string) {
  return sql<number | null>`(select sp.price from product_sale_prices sp
    join product_sales s on s.id = sp.sale_id
    where sp.variant_id = ${sql.raw(variant)}.id and ${saleActiveSql("s")} limit 1)`;
}

/** Preis im Shop: der niedrigere aus normalem Preis und laufendem Rabatt (`variant` = SQL-Name) */
export function shopPriceSql(variant: string) {
  const v = sql.raw(variant);
  return sql<number>`least(${v}.price_gross, coalesce(${salePriceSql(variant)}, ${v}.price_gross))`;
}

/** Ende eines Angebots: Mitternacht nach dem letzten Tag (Deutschland) */
export function saleEndsAt(endsOn: string): Date {
  return berlinHour(addDays(endsOn, 1), 0);
}

/**
 * Rabatt starten: alle Varianten des Artikels, je `percent` vom Tiefstpreis der letzten 30 Tage
 * (frühere Rabatte eingerechnet). Unter Sperre des Artikels: aktiv und kein anderer läuft.
 */
export async function startSale(
  tx: Tx,
  tenantId: string,
  input: { productId: string; percent: number; endsOn: string; userId: string | null },
  now = new Date(),
): Promise<ActiveSale> {
  const [product] = await tx
    .select({ active: products.active })
    .from(products)
    .where(eq(products.id, input.productId))
    .for("update");
  if (!product) throw new SaleError("Artikel nicht gefunden.");
  if (!product.active) throw new SaleError("Der Artikel ist nicht aktiv.");
  if ((await activeSales(tx, [input.productId], now)).size > 0)
    throw new SaleError("Für diesen Artikel läuft schon ein befristeter Rabatt.");
  const endsAt = saleEndsAt(input.endsOn);
  if (endsAt <= now) throw new SaleError("Das Ende liegt in der Vergangenheit.");
  const sales = await insertSales(tx, tenantId, { ...input, productIds: [input.productId] }, now);
  const sale = sales.get(input.productId);
  if (!sale)
    throw new SaleError("Der Artikel hat keinen Preis über 0 € – oder der Rabatt ist zu hoch.");
  return sale;
}

interface SalesInput {
  productIds: string[];
  percent: number;
  endsOn: string;
  userId: string | null;
  /** Rabattaktion (Sprint M20), zu der die Rabatte gehören */
  promotionId?: string;
}

/** Zeilen je INSERT – PostgreSQL erlaubt 65 535 Parameter je Abfrage */
const INSERT_ROWS = 5000;

/**
 * Preise je Variante berechnen und die Rabatte anlegen, in wenigen Abfragen auch für sehr viele
 * Artikel. Artikel ohne Preis über 0 € bleiben weg. Sperren und Prüfen macht die Aufruferin.
 */
async function insertSales(
  tx: Tx,
  tenantId: string,
  input: SalesInput,
  now: Date,
): Promise<Map<string, ActiveSale>> {
  const rows = await tx
    .select({ id: variants.id, productId: variants.productId, price: variants.priceGross })
    .from(variants)
    .where(inArray(variants.productId, input.productIds))
    .orderBy(asc(variants.productId), asc(variants.position), asc(variants.id));
  const lowest = await lowestPrices(
    tx,
    rows.map((r) => r.id),
    { at: now },
  );
  const prices = new Map<string, Map<string, SalePrice>>();
  for (const r of rows) {
    const price = salePrice(r.price, lowest.get(r.id), input.percent);
    if (price <= 0) continue;
    const product = prices.get(r.productId) ?? new Map<string, SalePrice>();
    product.set(r.id, { price, reference: saleReference(r.price, lowest.get(r.id)) });
    prices.set(r.productId, product);
  }
  const sales = new Map<string, ActiveSale>();
  if (prices.size === 0) return sales;
  const products = [...prices.keys()];
  for (let i = 0; i < products.length; i += INSERT_ROWS) {
    const inserted = await tx
      .insert(productSales)
      .values(
        products.slice(i, i + INSERT_ROWS).map((productId) => ({
          tenantId,
          productId,
          percent: input.percent,
          startsAt: now,
          endsAt: saleEndsAt(input.endsOn),
          endsOn: input.endsOn,
          promotionId: input.promotionId ?? null,
          createdBy: input.userId,
        })),
      )
      .returning({ id: productSales.id, productId: productSales.productId });
    for (const { id, productId } of inserted)
      sales.set(productId, {
        id,
        productId,
        percent: input.percent,
        endsOn: input.endsOn,
        prices: prices.get(productId)!,
      });
  }
  const priceRows = [...sales.values()].flatMap((sale) =>
    [...sale.prices].map(([variantId, p]) => ({
      tenantId,
      saleId: sale.id,
      variantId,
      price: p.price,
      reference: p.reference,
    })),
  );
  for (let i = 0; i < priceRows.length; i += INSERT_ROWS)
    await tx.insert(productSalePrices).values(priceRows.slice(i, i + INSERT_ROWS));
  return sales;
}

/**
 * Rabatte einer Rabattaktion starten (Sprint M20). Erwartet schon gesperrte, geprüfte Artikel
 * (siehe queries/promotions.ts); wer keinen Preis über 0 € hat, fehlt im Ergebnis.
 */
export async function startPromotionSales(
  tx: Tx,
  tenantId: string,
  input: SalesInput & { promotionId: string },
  now = new Date(),
): Promise<Map<string, ActiveSale>> {
  if (saleEndsAt(input.endsOn) <= now) throw new SaleError("Das Ende liegt in der Vergangenheit.");
  if (input.productIds.length === 0) return new Map();
  return insertSales(tx, tenantId, input, now);
}

/** Rabatt vorzeitig beenden; false = lief nicht mehr */
export async function endSale(
  tx: Tx,
  saleId: string,
  reason: "manual" | "check" | "stopped",
): Promise<boolean> {
  const rows = await tx
    .update(productSales)
    .set({ endedAt: sql`now()`, endReason: reason })
    .where(and(eq(productSales.id, saleId), isNull(productSales.endedAt)))
    .returning({ id: productSales.id });
  return rows.length > 0;
}

/** Rabatt eines Laufs vorzeitig beenden – bei einer Rabattaktion (Sprint M20) alle ihre Rabatte */
export async function endRunSales(
  tx: Tx,
  run: { saleId: string | null; promotionId: string | null },
  reason: "manual" | "check" | "stopped",
): Promise<void> {
  if (run.promotionId)
    await tx
      .update(productSales)
      .set({ endedAt: sql`now()`, endReason: reason })
      .where(and(eq(productSales.promotionId, run.promotionId), isNull(productSales.endedAt)));
  else if (run.saleId) await endSale(tx, run.saleId, reason);
}

/** Läuft der Rabatt eines Laufs noch? Bei einer Rabattaktion: mindestens einer davon */
export async function runSaleIsActive(
  tx: Tx,
  run: { saleId: string | null; promotionId: string | null },
  now = new Date(),
): Promise<boolean> {
  if (!run.promotionId) return !!run.saleId && saleIsActive(tx, run.saleId, now);
  const [row] = await tx
    .select({ id: productSales.id })
    .from(productSales)
    .where(
      and(eq(productSales.promotionId, run.promotionId), saleActiveSql('"product_sales"', now)),
    )
    .limit(1);
  return !!row;
}

/** Läuft der Rabatt noch? */
export async function saleIsActive(tx: Tx, saleId: string, now = new Date()): Promise<boolean> {
  const [row] = await tx
    .select({ id: productSales.id })
    .from(productSales)
    .where(and(eq(productSales.id, saleId), saleActiveSql('"product_sales"', now)));
  return !!row;
}

/** Laufende Rabatte je Artikel */
export async function activeSales(
  tx: Tx,
  productIds: string[],
  now = new Date(),
): Promise<Map<string, ActiveSale>> {
  if (productIds.length === 0) return new Map();
  const rows = await tx
    .select({
      id: productSales.id,
      productId: productSales.productId,
      percent: productSales.percent,
      endsOn: productSales.endsOn,
      variantId: productSalePrices.variantId,
      price: productSalePrices.price,
      reference: productSalePrices.reference,
    })
    .from(productSales)
    .innerJoin(productSalePrices, eq(productSalePrices.saleId, productSales.id))
    .where(
      and(
        inArray(productSales.productId, productIds),
        isNull(productSales.endedAt),
        lte(productSales.startsAt, now),
        gt(productSales.endsAt, now),
      ),
    );
  const sales = new Map<string, ActiveSale>();
  for (const r of rows) {
    const sale = sales.get(r.productId) ?? {
      id: r.id,
      productId: r.productId,
      percent: r.percent,
      endsOn: r.endsOn,
      prices: new Map<string, SalePrice>(),
    };
    sale.prices.set(r.variantId, { price: r.price, reference: r.reference });
    sales.set(r.productId, sale);
  }
  return sales;
}

/** Laufende Rabattpreise je Variante (Warenkorb, Kasse) */
export async function activeSalePrices(
  tx: Tx,
  variantIds: string[],
  now = new Date(),
): Promise<Map<string, SalePrice & { percent: number; endsOn: string }>> {
  if (variantIds.length === 0) return new Map();
  const rows = await tx
    .select({
      variantId: productSalePrices.variantId,
      price: productSalePrices.price,
      reference: productSalePrices.reference,
      percent: productSales.percent,
      endsOn: productSales.endsOn,
    })
    .from(productSalePrices)
    .innerJoin(productSales, eq(productSales.id, productSalePrices.saleId))
    .where(
      and(
        inArray(productSalePrices.variantId, variantIds),
        isNull(productSales.endedAt),
        lte(productSales.startsAt, now),
        gt(productSales.endsAt, now),
      ),
    );
  return new Map(rows.map(({ variantId, ...r }) => [variantId, r]));
}
