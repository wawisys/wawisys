import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { remnantPercentOf, remnantPrice, remnantReference } from "../remnant-rules.js";
import { productImages, products, stockLevels, variants } from "../schema/index.js";
import { lowestPrices } from "./prices.js";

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
  /** Warenwert nach Normalpreis – höchster zuerst */
  rank: number;
}

/** Infrage kommende Restbestände, nach Warenwert sortiert (höchster zuerst) */
export async function remnantCandidates(tx: Tx, at = new Date()): Promise<RemnantCandidate[]> {
  const rows = await tx
    .select({
      productId: products.id,
      productTitle: products.title,
      description: products.description,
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
        eq(products.remnant, true),
        isNull(products.remnantReducedAt),
        eq(products.active, true),
        eq(products.membersOnly, false),
        eq(products.isSet, false),
        sql`exists (select 1 from ${productImages} i where i.product_id = ${products.id})`,
      ),
    )
    .orderBy(asc(products.id), asc(variants.position), asc(variants.id));
  const lowest = await lowestPrices(
    tx,
    rows.map((r) => r.variantId),
    { at },
  );
  const byProduct = new Map<string, RemnantCandidate>();
  for (const r of rows) {
    const found = byProduct.get(r.productId);
    if (found) {
      found.stock += r.stock;
      found.rank += r.stock * r.price;
      continue;
    }
    const reference = remnantReference(r.price, lowest.get(r.variantId));
    byProduct.set(r.productId, {
      productId: r.productId,
      productTitle: r.productTitle,
      description: r.description,
      variantId: r.variantId,
      percent: r.percent,
      currentPrice: r.price,
      reference,
      newPrice: remnantPrice(r.price, lowest.get(r.variantId), r.percent),
      stock: r.stock,
      rank: r.stock * r.price,
    });
  }
  return [...byProduct.values()]
    .filter((c) => c.stock > 0 && c.newPrice > 0)
    .sort((a, b) => b.rank - a.rank || a.productTitle.localeCompare(b.productTitle));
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
      reducedAt: products.remnantReducedAt,
      active: products.active,
    })
    .from(products)
    .where(eq(products.id, productId))
    .for("update");
  if (!product) throw new RemnantError("Artikel nicht gefunden.");
  if (!product.remnant)
    throw new RemnantError("Der Artikel ist nicht mehr als Restbestand markiert.");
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
    .set({ remnantReducedAt: sql`now()`, updatedAt: sql`now()` })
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
    .set({ remnantReducedAt: null, updatedAt: sql`now()` })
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

/** Haken „Restbestand für KI Automat“ und Prozent am Artikel; false = Artikel nicht gefunden */
export async function setProductRemnant(
  tx: Tx,
  productId: string,
  remnant: boolean,
  percent: number,
): Promise<boolean> {
  const rows = await tx
    .update(products)
    .set({ remnant, remnantPercent: percent, updatedAt: sql`now()` })
    .where(eq(products.id, productId))
    .returning({ id: products.id });
  return rows.length > 0;
}
