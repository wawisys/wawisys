import { groupPriceRanges, tierHints, withTenant, type StorefrontProductCard } from "@wawisys/db";
import { db } from "./db";
import type { Front } from "./front";
import { shopGroup } from "./portal";

/**
 * B2B-Preise (Sprint C12): Kacheln für angemeldete Kunden einer Gruppe mit dem Gruppenpreis –
 * bei Nettopreisen netto (`net`). Für alle der Hinweis auf Staffelpreise (Sprint C16).
 */
export async function withGroupPrices<T extends StorefrontProductCard>(
  front: Front,
  cards: T[],
): Promise<T[]> {
  const group = await shopGroup(front);
  if (cards.length === 0) return cards;
  const showNet = Boolean(group?.showNet) && !front.smallBusiness;
  const ids = cards.map((c) => c.id);
  const { ranges, hints } = await withTenant(db, front.shop.tenantId, async (tx) => ({
    ranges: group
      ? await groupPriceRanges(tx, { id: group.id, percent: group.percent, showNet }, ids)
      : null,
    hints: await tierHints(tx, ids, group),
  }));
  return cards.map((c) => {
    const range = ranges?.get(c.id);
    const tierFrom = hints.get(c.id);
    return {
      ...c,
      ...(range ? { minPrice: range.min, maxPrice: range.max, net: showNet } : {}),
      ...(tierFrom ? { tierFrom } : {}),
    };
  });
}
