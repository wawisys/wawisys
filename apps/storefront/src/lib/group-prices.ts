import { groupPriceRanges, withTenant, type StorefrontProductCard } from "@wawisys/db";
import { db } from "./db";
import type { Front } from "./front";
import { shopGroup } from "./portal";

/**
 * B2B-Preise (Sprint C12): Kacheln für angemeldete Kunden einer Gruppe mit dem Gruppenpreis –
 * bei Nettopreisen netto (`net`). Ohne Gruppe bleiben die Kacheln, wie sie sind.
 */
export async function withGroupPrices<T extends StorefrontProductCard>(
  front: Front,
  cards: T[],
): Promise<T[]> {
  const group = await shopGroup(front);
  if (!group || cards.length === 0) return cards;
  const showNet = group.showNet && !front.smallBusiness;
  const ranges = await withTenant(db, front.shop.tenantId, (tx) =>
    groupPriceRanges(
      tx,
      { id: group.id, percent: group.percent, showNet },
      cards.map((c) => c.id),
    ),
  );
  return cards.map((c) => {
    const range = ranges.get(c.id);
    return range ? { ...c, minPrice: range.min, maxPrice: range.max, net: showNet } : c;
  });
}
