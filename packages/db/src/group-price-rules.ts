/*
 * B2B-Preise (Sprint C12) als reine Funktionen. Alle Preise brutto in Cent. Ein Kunde in einer
 * Gruppe zahlt beim Einmalkauf den festen Gruppenpreis der Variante, sonst den Listenpreis
 * abzüglich des Gruppenrabatts. Ist er zugleich Mitglied (S8), gilt der niedrigere Preis.
 */

export interface PriceGroup {
  id: string;
  name: string;
  /** Rabatt in Prozent ohne festen Preis */
  percent: number;
  /** Nettopreise „zzgl. MwSt.“ anzeigen */
  showNet: boolean;
  /** Feste Preise je Variante (brutto, Cent) */
  prices: Record<string, number>;
}

export const GROUP_PERCENT_MAX = 90;

/** Listenpreis abzüglich Prozent, gerundet wie der Mitgliederrabatt (`applyDiscount`) */
export function discounted(listPrice: number, percent: number): number {
  return Math.max(0, listPrice - Math.round((listPrice * percent) / 100));
}

/** Stückpreis der Variante für die Gruppe (Einmalkauf) */
export function groupUnitPrice(
  listPrice: number,
  variantId: string,
  group: Pick<PriceGroup, "percent" | "prices">,
): number {
  const fixed = group.prices[variantId];
  return fixed !== undefined ? fixed : discounted(listPrice, group.percent);
}

/**
 * Bester Einmalkauf-Preis aus Liste, Mitgliederrabatt, Gruppe und Staffel (C14). Rabatte stapeln
 * sich nicht: es gilt der niedrigste Preis.
 */
export function oneTimePrice(
  listPrice: number,
  variantId: string,
  memberPercent: number | null,
  group: Pick<PriceGroup, "percent" | "prices"> | null,
  /** Staffelrabatt in Prozent für die Menge im Korb (`tierPercent`); 0 = keiner */
  tier = 0,
): number {
  let price = listPrice;
  if (memberPercent) price = Math.min(price, discounted(listPrice, memberPercent));
  if (group) price = Math.min(price, groupUnitPrice(listPrice, variantId, group));
  if (tier) price = Math.min(price, discounted(listPrice, tier));
  return price;
}

/*
 * Staffelpreise (Sprint C14): je Artikel „ab n Stück x % Rabatt“ auf den Listenpreis, für alle
 * Kunden oder für eine Kundengruppe. Hat die Gruppe des Kunden eigene Stufen für den Artikel,
 * gelten nur diese, sonst die für alle. Gezählt werden alle Varianten des Artikels im Korb
 * zusammen (nur Einmalkäufe).
 */

export interface PriceTier {
  minQuantity: number;
  percent: number;
}

export const TIER_MIN_QUANTITY = 2;
export const TIER_MAX_QUANTITY = 9999;
/** Stufen je Artikel und Gruppe */
export const TIER_MAX_COUNT = 10;

/** Stufen für den Kunden: die seiner Gruppe, wenn es welche gibt, sonst die für alle */
export function tiersFor(
  tiers: (PriceTier & { groupId: string | null })[],
  groupId: string | null,
): PriceTier[] {
  const own = groupId ? tiers.filter((t) => t.groupId === groupId) : [];
  const chosen = own.length > 0 ? own : tiers.filter((t) => t.groupId === null);
  return chosen
    .map(({ minQuantity, percent }) => ({ minQuantity, percent }))
    .sort((a, b) => a.minQuantity - b.minQuantity);
}

/** Rabatt in Prozent für die Menge: die beste erreichte Stufe; 0 = keine */
export function tierPercent(tiers: PriceTier[], quantity: number): number {
  let best = 0;
  for (const t of tiers) if (quantity >= t.minQuantity && t.percent > best) best = t.percent;
  return best;
}

/** Nächste Stufe mit mehr Rabatt, als die Menge schon bringt; null = keine mehr */
export function nextTier(
  tiers: PriceTier[],
  quantity: number,
): (PriceTier & { missing: number }) | null {
  const now = tierPercent(tiers, quantity);
  const next = tiers
    .filter((t) => t.minQuantity > quantity && t.percent > now)
    .sort((a, b) => a.minQuantity - b.minQuantity)[0];
  return next ? { ...next, missing: next.minQuantity - quantity } : null;
}

/** Deutsche Fehlermeldung oder null */
export function tierProblem(input: PriceTier): string | null {
  if (
    !Number.isInteger(input.minQuantity) ||
    input.minQuantity < TIER_MIN_QUANTITY ||
    input.minQuantity > TIER_MAX_QUANTITY
  )
    return `Die Menge muss zwischen ${TIER_MIN_QUANTITY} und ${TIER_MAX_QUANTITY} Stück liegen.`;
  if (!Number.isInteger(input.percent) || input.percent < 1 || input.percent > GROUP_PERCENT_MAX)
    return `Der Rabatt muss zwischen 1 und ${GROUP_PERCENT_MAX} % liegen.`;
  return null;
}

/** Netto aus brutto für die Anzeige (Rechnung und DATEV rechnen weiter je Steuersatz) */
export function netPrice(gross: number, taxRate: number): number {
  return Math.round((gross * 100) / (100 + taxRate));
}

/** Brutto aus netto – für Eingaben im Admin bei Gruppen mit Nettopreisen */
export function grossPrice(net: number, taxRate: number): number {
  return Math.round((net * (100 + taxRate)) / 100);
}

/** Deutsche Fehlermeldung oder null */
export function groupProblem(input: { name: string; percent: number }): string | null {
  const name = input.name.trim();
  if (!name) return "Bitte gib der Gruppe einen Namen.";
  if (name.length > 60) return "Der Name darf höchstens 60 Zeichen haben.";
  if (!Number.isInteger(input.percent) || input.percent < 0 || input.percent > GROUP_PERCENT_MAX)
    return `Der Rabatt muss zwischen 0 und ${GROUP_PERCENT_MAX} % liegen.`;
  return null;
}

/** Hinweise im Warenkorb: angewandte Stufe und was bis zur nächsten fehlt */
export function tierNotes(
  tier: { percent: number | null; next: (PriceTier & { missing: number }) | null } | null,
): { applied: string | null; next: string | null } {
  return {
    applied: tier?.percent ? `Staffelpreis: ${tier.percent} % günstiger` : null,
    next: tier?.next
      ? `Noch ${tier.next.missing} Stück, dann ${tier.next.percent} % günstiger (ab ${tier.next.minQuantity} Stück)`
      : null,
  };
}
