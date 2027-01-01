import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import {
  remnantPercentOf,
  remnantPrice,
  remnantReference,
  slowMoverReason,
  type SlowMoverLimits,
} from "../remnant-rules.js";
import { salesWindowDays } from "../reorder-rules.js";
import {
  productImages,
  products,
  stockLevels,
  supplierItems,
  suppliers,
  variants,
} from "../schema/index.js";
import { lowestPrices } from "./prices.js";
import { saleActiveSql } from "./sales.js";
import { salesByVariant } from "./purchasing.js";
import { subscriptionNeeds } from "./subscription-planning.js";

/*
 * Restbestand im KI Automat: Artikel mit Haken „Restbestand für KI Automat“. Der Automat senkt den
 * Preis aller Varianten dauerhaft um die eingetragenen Prozent, gerechnet vom niedrigsten Preis
 * der letzten 30 Tage (PAngV § 11), und bewirbt ihn eine Woche. Je Artikel nur einmal – danach
 * steht `remnant_reduced_at`. Alle Funktionen erwarten withTenant.
 */

export class RemnantError extends Error {}

export interface RemnantCandidate {
  productId: string;
  productTitle: string;
  description: string;
  /** Variante für Banner und Prüfung: die erste */
  variantId: string;
  percent: number;
  /** Preis der Variante heute */
  currentPrice: number;
  /** Tiefstpreis der letzten 30 Tage (höchstens der aktuelle) */
  reference: number;
  /** Preis nach der Senkung */
  newPrice: number;
  /** Stück aller Varianten im Shop */
  stock: number;
  /** Gebundener Warenwert in Cent: Bestand × EK netto, ohne EK × Preis – höchster zuerst */
  rank: number;
  /** „flag“ = Haken am Artikel, „auto“ = vom Automaten gefunden (Sprint M15) */
  source: "flag" | "auto";
  /** Warum: „Haken am Artikel“, „seit 143 Tagen kein Verkauf“, „Bestand reicht 11 Monate“ */
  reason: string;
}

/** Ladenhüter selbst finden (Sprint M15): Grenzen und Rabatt aus den Einstellungen */
export interface RemnantAuto extends SlowMoverLimits {
  percent: number;
}

const DAY = 86_400_000;
const MONTH_DAYS = 30;

/**
 * Infrage kommende Restbestände: erst die angehakten, dann – mit `auto` – Ladenhüter nach
 * gebundenem Warenwert. Aktiv, mit Bild, Bestand, kein Set, nicht nur für Mitglieder, noch nicht
 * gesenkt und nicht „Nie als Restposten“.
 */
export async function remnantCandidates(
  tx: Tx,
  at = new Date(),
  { auto = null }: { auto?: RemnantAuto | null } = {},
): Promise<RemnantCandidate[]> {
  const rows = await tx
    .select({
      productId: products.id,
      productTitle: products.title,
      description: products.description,
      flagged: products.remnant,
      percent: products.remnantPercent,
      variantId: variants.id,
      price: variants.priceGross,
      position: variants.position,
      stock: sql<number>`greatest(coalesce(${stockLevels.onHand}, 0), 0)::int`,
    })
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .leftJoin(stockLevels, eq(stockLevels.variantId, variants.id))
    .where(
      and(
        auto
          ? or(eq(products.remnant, true), eq(products.remnantExcluded, false))
          : eq(products.remnant, true),
        isNull(products.remnantReducedAt),
        eq(products.active, true),
        eq(products.membersOnly, false),
        eq(products.isSet, false),
        isNull(products.box),
        sql`exists (select 1 from ${productImages} i where i.product_id = ${products.id})`,
        // Läuft ein befristeter Rabatt (M19), wartet der Restposten bis danach
        sql`not exists (select 1 from product_sales s where s.product_id = ${products.id}
          and ${saleActiveSql("s")})`,
      ),
    )
    .orderBy(asc(products.id), asc(variants.position), asc(variants.id));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.variantId);
  const lowest = await lowestPrices(tx, ids, { at });
  const cost = await purchasePrices(tx, ids);
  const sales = auto ? await salesByVariant(tx, new Date(at.getTime() - auto.days * DAY)) : null;
  const need = new Map<string, number>();
  if (auto) {
    const until = new Date(at.getTime() + auto.months * MONTH_DAYS * DAY);
    for (const n of (await subscriptionNeeds(tx, until)).needs)
      need.set(n.variantId, (need.get(n.variantId) ?? 0) + n.quantity);
  }
  const days = (from: Date | null | undefined) =>
    from ? Math.floor((at.getTime() - from.getTime()) / DAY) : null;
  type Group = {
    first: (typeof rows)[number];
    stock: number;
    rank: number;
    sold: number;
    need: number;
    windowDays: number;
    daysSinceSale: number | null;
    ageDays: number | null;
  };
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const sale = sales?.get(r.variantId);
    const group = groups.get(r.productId) ?? {
      first: r,
      stock: 0,
      rank: 0,
      sold: 0,
      need: 0,
      windowDays: 0,
      daysSinceSale: null,
      ageDays: null,
    };
    group.stock += r.stock;
    group.rank += r.stock * (cost.get(r.variantId) ?? r.price);
    group.sold += sale?.sold ?? 0;
    group.need += need.get(r.variantId) ?? 0;
    if (auto) {
      group.windowDays = Math.max(
        group.windowDays,
        Math.min(auto.days, salesWindowDays(sale?.first ?? null, at)),
      );
      const since = days(sale?.lastSale);
      if (since !== null && (group.daysSinceSale === null || since < group.daysSinceSale))
        group.daysSinceSale = since;
      const age = days(sale?.first);
      if (age !== null && (group.ageDays === null || age > group.ageDays)) group.ageDays = age;
    }
    groups.set(r.productId, group);
  }
  const found: RemnantCandidate[] = [];
  for (const [productId, g] of groups) {
    if (g.stock <= 0) continue;
    const reason = g.first.flagged
      ? "Haken am Artikel"
      : auto
        ? slowMoverReason(
            {
              onHand: g.stock,
              sold: g.sold,
              windowDays: g.windowDays,
              daysSinceSale: g.daysSinceSale,
              ageDays: g.ageDays,
              subscriptionNeed: g.need,
            },
            auto,
          )
        : null;
    if (!reason) continue;
    const percent = g.first.flagged ? g.first.percent : auto!.percent;
    const newPrice = remnantPrice(g.first.price, lowest.get(g.first.variantId), percent);
    if (newPrice <= 0) continue;
    found.push({
      productId,
      productTitle: g.first.productTitle,
      description: g.first.description,
      variantId: g.first.variantId,
      percent,
      currentPrice: g.first.price,
      reference: remnantReference(g.first.price, lowest.get(g.first.variantId)),
      newPrice,
      stock: g.stock,
      rank: g.rank,
      source: g.first.flagged ? "flag" : "auto",
      reason,
    });
  }
  return found.sort(
    (a, b) =>
      Number(b.source === "flag") - Number(a.source === "flag") ||
      b.rank - a.rank ||
      a.productTitle.localeCompare(b.productTitle),
  );
}

/** EK netto vom Hauptlieferanten (sonst vom ersten aktiven) je Variante */
async function purchasePrices(tx: Tx, ids: string[]): Promise<Map<string, number>> {
  const items = await tx
    .select({ variantId: supplierItems.variantId, price: supplierItems.purchasePrice })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(
      and(
        inArray(supplierItems.variantId, ids),
        eq(suppliers.active, true),
        isNotNull(supplierItems.purchasePrice),
      ),
    )
    .orderBy(desc(supplierItems.preferred), asc(suppliers.name));
  const prices = new Map<string, number>();
  for (const i of items) if (!prices.has(i.variantId)) prices.set(i.variantId, i.price!);
  return prices;
}

/**
 * Preis senken (Livegang des Laufs): alle Varianten um `percent` vom jeweiligen Tiefstpreis der
 * letzten 30 Tage. Prüft unter Sperre, dass der Artikel noch Restbestand, aktiv und ungesenkt ist.
 * Gibt die alten Preise je Variante zurück (zum Zurücknehmen).
 */
export async function applyRemnant(
  tx: Tx,
  productId: string,
  percent: number,
  at = new Date(),
): Promise<Record<string, number>> {
  const [product] = await tx
    .select({
      remnant: products.remnant,
      excluded: products.remnantExcluded,
      reducedAt: products.remnantReducedAt,
      active: products.active,
    })
    .from(products)
    .where(eq(products.id, productId))
    .for("update");
  if (!product) throw new RemnantError("Artikel nicht gefunden.");
  // Vom Automaten gefunden (Sprint M15): erlaubt, solange nicht „Nie als Restposten“
  if (!product.remnant && product.excluded)
    throw new RemnantError("Der Artikel steht auf „Nie als Restposten“.");
  if (product.reducedAt) throw new RemnantError("Der Preis wurde schon gesenkt.");
  if (!product.active) throw new RemnantError("Der Artikel ist nicht aktiv.");
  const rows = await tx
    .select({ id: variants.id, price: variants.priceGross })
    .from(variants)
    .where(eq(variants.productId, productId))
    .for("update");
  const lowest = await lowestPrices(
    tx,
    rows.map((r) => r.id),
    { at },
  );
  const previous: Record<string, number> = {};
  for (const r of rows) {
    const price = remnantPrice(r.price, lowest.get(r.id), percent);
    previous[r.id] = r.price;
    if (price !== r.price && price > 0)
      await tx.update(variants).set({ priceGross: price }).where(eq(variants.id, r.id));
  }
  await tx
    .update(products)
    // Zeit der Transaktion – wie der Eintrag im Preisverlauf; davor liegt der Tiefstpreis
    // Gefundene Ladenhüter bekommen den Haken – Shop und Preisvorschläge kennen sie so als Restposten
    .set({ remnant: true, remnantReducedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(products.id, productId));
  return previous;
}

/**
 * Senkung zurücknehmen (Prüfung der Shopseite nicht bestanden): alte Preise wieder, aber nur bei
 * Varianten, deren Preis seitdem niemand geändert hat. Der Artikel kommt wieder infrage.
 */
export async function restoreRemnant(
  tx: Tx,
  productId: string,
  previous: Record<string, number>,
  reduced: Record<string, number>,
  /** Vom Automaten gefunden (Sprint M15): der Haken kam erst mit der Senkung und geht wieder */
  { unflag = false }: { unflag?: boolean } = {},
): Promise<void> {
  const ids = Object.keys(previous);
  if (ids.length > 0) {
    const rows = await tx
      .select({ id: variants.id, price: variants.priceGross })
      .from(variants)
      .where(and(eq(variants.productId, productId), inArray(variants.id, ids)))
      .for("update");
    for (const r of rows)
      if (reduced[r.id] === undefined || reduced[r.id] === r.price)
        await tx.update(variants).set({ priceGross: previous[r.id]! }).where(eq(variants.id, r.id));
  }
  await tx
    .update(products)
    .set({ remnantReducedAt: null, ...(unflag ? { remnant: false } : {}), updatedAt: sql`now()` })
    .where(eq(products.id, productId));
}

/** Preise je Variante eines Artikels (nach der Senkung, für restoreRemnant) */
export async function variantPrices(tx: Tx, productId: string): Promise<Record<string, number>> {
  const rows = await tx
    .select({ id: variants.id, price: variants.priceGross })
    .from(variants)
    .where(eq(variants.productId, productId));
  return Object.fromEntries(rows.map((r) => [r.id, r.price]));
}

/**
 * Hinweis im Shop: gesenkt innerhalb der letzten 30 Tage → Tiefstpreis vor der Senkung je Variante
 * und der Rabatt dazu. Älter oder ohne Verlauf: nur „Restposten“.
 */
export async function remnantNotes(
  tx: Tx,
  reducedAt: Date,
  current: { id: string; price: number }[],
): Promise<Map<string, { reference: number; percent: number }>> {
  const before = await lowestPrices(
    tx,
    current.map((v) => v.id),
    { at: reducedAt },
  );
  const notes = new Map<string, { reference: number; percent: number }>();
  for (const v of current) {
    const reference = before.get(v.id);
    if (reference === undefined) continue;
    const percent = remnantPercentOf(reference, v.price);
    if (percent > 0) notes.set(v.id, { reference, percent });
  }
  return notes;
}

/**
 * Haken „Restbestand für KI Automat“, Prozent und „Nie als Restposten“ (Sprint M15) am Artikel;
 * false = Artikel nicht gefunden
 */
export async function setProductRemnant(
  tx: Tx,
  productId: string,
  remnant: boolean,
  percent: number,
  excluded = false,
): Promise<boolean> {
  if (remnant && excluded)
    throw new RemnantError("Entweder Restbestand oder „Nie als Restposten“ – nicht beides.");
  const rows = await tx
    .update(products)
    .set({ remnant, remnantPercent: percent, remnantExcluded: excluded, updatedAt: sql`now()` })
    .where(eq(products.id, productId))
    .returning({ id: products.id });
  return rows.length > 0;
}

/** „Nie als Restposten“ setzen oder aufheben (Reiter „Restposten“); false = nicht gefunden */
export async function setRemnantExcluded(
  tx: Tx,
  productId: string,
  excluded: boolean,
): Promise<boolean> {
  const rows = await tx
    .update(products)
    .set({
      remnantExcluded: excluded,
      ...(excluded ? { remnant: false } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(products.id, productId))
    .returning({ id: products.id });
  return rows.length > 0;
}

/** Artikel mit „Nie als Restposten“, nach Titel */
export async function excludedRemnants(tx: Tx): Promise<{ productId: string; title: string }[]> {
  return tx
    .select({ productId: products.id, title: products.title })
    .from(products)
    .where(eq(products.remnantExcluded, true))
    .orderBy(asc(products.title));
}
