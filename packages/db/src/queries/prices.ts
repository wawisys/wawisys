import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Tx } from "../client.js";
import { priceHistory } from "../schema/index.js";

/*
 * Preisverlauf (KI Automat Sprint 1). Geschrieben wird nur per Trigger (Migration 0124) bei jeder
 * Änderung von variants.price_gross. Alle Funktionen erwarten withTenant.
 */

export interface PricePoint {
  priceGross: number;
  validFrom: Date;
}

/** Verlauf einer Variante, neueste zuerst */
export async function priceHistoryFor(
  tx: Tx,
  variantId: string,
  limit = 50,
): Promise<PricePoint[]> {
  return tx
    .select({ priceGross: priceHistory.priceGross, validFrom: priceHistory.validFrom })
    .from(priceHistory)
    .where(eq(priceHistory.variantId, variantId))
    .orderBy(desc(priceHistory.validFrom), desc(priceHistory.id))
    .limit(limit);
}

/**
 * Niedrigster Preis je Variante in den `days` Tagen vor `at` (PAngV § 11): alle Preise, die in
 * diesem Zeitraum galten – auch der, der zu Beginn schon galt. Ohne Verlauf kein Eintrag.
 */
export async function lowestPrices(
  tx: Tx,
  variantIds: string[],
  { days = 30, at = new Date() }: { days?: number; at?: Date } = {},
): Promise<Map<string, number>> {
  if (variantIds.length === 0) return new Map();
  const since = new Date(at.getTime() - days * 86_400_000);
  // Preise, die im Zeitraum begonnen haben …
  const inside = await tx
    .select({
      variantId: priceHistory.variantId,
      min: sql<number>`min(${priceHistory.priceGross})::int`,
    })
    .from(priceHistory)
    .where(
      and(
        inArray(priceHistory.variantId, variantIds),
        gte(priceHistory.validFrom, since),
        lt(priceHistory.validFrom, at),
      ),
    )
    .groupBy(priceHistory.variantId);
  // … und der, der zu Beginn galt
  const before = await tx
    .selectDistinctOn([priceHistory.variantId], {
      variantId: priceHistory.variantId,
      priceGross: priceHistory.priceGross,
    })
    .from(priceHistory)
    .where(and(inArray(priceHistory.variantId, variantIds), lt(priceHistory.validFrom, since)))
    .orderBy(asc(priceHistory.variantId), desc(priceHistory.validFrom), desc(priceHistory.id));
  const result = new Map<string, number>();
  for (const row of [...inside.map((r) => ({ ...r, priceGross: r.min })), ...before]) {
    const current = result.get(row.variantId);
    if (current === undefined || row.priceGross < current)
      result.set(row.variantId, row.priceGross);
  }
  return result;
}
