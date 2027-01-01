import { formatPrice, formatPriceInput, parsePrice } from "./catalog-rules.js";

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
  /** Staffelpreis für die Menge im Korb (`tierPrice`); null = keiner */
  tier: number | null = null,
): number {
  let price = listPrice;
  if (memberPercent) price = Math.min(price, discounted(listPrice, memberPercent));
  if (group) price = Math.min(price, groupUnitPrice(listPrice, variantId, group));
  if (tier !== null) price = Math.min(price, tier);
  return price;
}

/*
 * Staffelpreise (Sprint C14, C16): je Artikel „ab n Stück x % Rabatt“ auf den Listenpreis oder je
 * Variante „ab n Stück fester Preis“, für alle Kunden oder für eine Kundengruppe. Hat die Gruppe
 * des Kunden eigene Stufen für den Artikel, gelten nur diese, sonst die für alle. Gezählt werden
 * alle Varianten des Artikels im Korb zusammen (nur Einmalkäufe).
 */

export interface PriceTier {
  minQuantity: number;
  /** Rabatt für alle Varianten; 0 = die Stufe hat nur feste Preise */
  percent: number;
  /** Feste Preise je Variante (brutto, Cent); eine Variante ohne Eintrag bekommt `percent` */
  prices?: Record<string, number>;
}

/** Was eine Stufe für eine Variante bedeutet; `percent` null = fester Preis */
export interface TierOffer {
  price: number;
  percent: number | null;
}

export type NextTier = TierOffer & { minQuantity: number; missing: number };

export const TIER_MIN_QUANTITY = 2;
export const TIER_MAX_QUANTITY = 9999;
/** Stufen je Artikel bzw. Variante und Gruppe */
export const TIER_MAX_COUNT = 10;

type TierRow =
  | { groupId: string | null; minQuantity: number; percent: number }
  | { groupId: string | null; minQuantity: number; variantId: string; priceGross: number };

/** Stufen für den Kunden: die seiner Gruppe, wenn es welche gibt, sonst die für alle */
export function tiersFor(rows: TierRow[], groupId: string | null): PriceTier[] {
  const own = groupId ? rows.filter((t) => t.groupId === groupId) : [];
  const chosen = own.length > 0 ? own : rows.filter((t) => t.groupId === null);
  const steps = new Map<number, PriceTier>();
  for (const row of chosen) {
    const step = steps.get(row.minQuantity) ?? { minQuantity: row.minQuantity, percent: 0 };
    if ("variantId" in row) step.prices = { ...step.prices, [row.variantId]: row.priceGross };
    else step.percent = row.percent;
    steps.set(row.minQuantity, step);
  }
  return [...steps.values()].sort((a, b) => a.minQuantity - b.minQuantity);
}

/** Preis der Variante auf dieser Stufe: der feste Preis oder der Rabatt, was niedriger ist */
export function tierOffer(tier: PriceTier, listPrice: number, variantId: string): TierOffer | null {
  const fixed = tier.prices?.[variantId];
  const reduced = tier.percent > 0 ? discounted(listPrice, tier.percent) : null;
  if (fixed !== undefined && (reduced === null || fixed < reduced))
    return { price: fixed, percent: null };
  return reduced === null ? null : { price: reduced, percent: tier.percent };
}

/** Bester Staffelpreis für die Menge; null = keine Stufe erreicht */
export function tierPrice(
  tiers: PriceTier[],
  quantity: number,
  listPrice: number,
  variantId: string,
): TierOffer | null {
  let best: TierOffer | null = null;
  for (const t of tiers) {
    if (quantity < t.minQuantity) continue;
    const offer = tierOffer(t, listPrice, variantId);
    if (offer && (!best || offer.price < best.price)) best = offer;
  }
  return best;
}

/** Nächste Stufe, die den heutigen Preis `current` wirklich senkt; null = keine mehr */
export function nextTier(
  tiers: PriceTier[],
  quantity: number,
  listPrice: number,
  variantId: string,
  current: number,
): NextTier | null {
  for (const t of [...tiers].sort((a, b) => a.minQuantity - b.minQuantity)) {
    if (t.minQuantity <= quantity) continue;
    const offer = tierOffer(t, listPrice, variantId);
    if (offer && offer.price < current)
      return { ...offer, minQuantity: t.minQuantity, missing: t.minQuantity - quantity };
  }
  return null;
}

/** Deutsche Fehlermeldung oder null */
export function tierQuantityProblem(minQuantity: number): string | null {
  return Number.isInteger(minQuantity) &&
    minQuantity >= TIER_MIN_QUANTITY &&
    minQuantity <= TIER_MAX_QUANTITY
    ? null
    : `Die Menge muss zwischen ${TIER_MIN_QUANTITY} und ${TIER_MAX_QUANTITY} Stück liegen.`;
}

/** Deutsche Fehlermeldung oder null */
export function tierProblem(input: { minQuantity: number; percent: number }): string | null {
  const quantity = tierQuantityProblem(input.minQuantity);
  if (quantity) return quantity;
  if (!Number.isInteger(input.percent) || input.percent < 1 || input.percent > GROUP_PERCENT_MAX)
    return `Der Rabatt muss zwischen 1 und ${GROUP_PERCENT_MAX} % liegen.`;
  return null;
}

/** Fester Staffelpreis: Menge gültig und unter dem normalen Preis. Deutsche Meldung oder null */
export function fixedTierProblem(
  input: { minQuantity: number; priceGross: number },
  listPrice: number,
): string | null {
  const quantity = tierQuantityProblem(input.minQuantity);
  if (quantity) return quantity;
  if (!Number.isInteger(input.priceGross) || input.priceGross < 1)
    return "Bitte gib einen gültigen Preis an.";
  if (input.priceGross >= listPrice)
    return `Der Staffelpreis ${formatPrice(input.priceGross)} muss unter dem normalen Preis ${formatPrice(listPrice)} liegen.`;
  return null;
}

/** Eine Stufe aus Text: Prozent für den Artikel oder fester Preis für die Variante */
export type ParsedTier =
  { minQuantity: number; percent: number } | { minQuantity: number; priceGross: number };

/**
 * Staffel aus einer Tabellenzelle, z. B. „10: 8,50; 50: 7,90“ oder „ab 10 Stück = 5 %“.
 * „keine“ = []; leer = null (unverändert); sonst eine deutsche Fehlermeldung.
 */
export function parseTiers(text: string): ParsedTier[] | null | string {
  const value = text.trim();
  if (!value) return null;
  if (/^(keine?|-|–)$/i.test(value)) return [];
  const tiers: ParsedTier[] = [];
  for (const part of value.split(/[;|\n]/)) {
    if (!part.trim()) continue;
    const m = /^(?:ab\s*)?(\d{1,5})\s*(?:stück|stk\.?|x)?\s*[:=]\s*(.+)$/i.exec(part.trim());
    if (!m) return `Staffel „${part.trim()}“ – bitte wie „10: 8,50“ oder „10: 5 %“ angeben.`;
    const minQuantity = Number(m[1]);
    const percent = /^(\d{1,3})\s*%$/.exec(m[2]!.trim());
    // Prozent (Artikel) und fester Preis (Variante) dürfen dieselbe Menge haben
    if (tiers.some((t) => t.minQuantity === minQuantity && "percent" in t === Boolean(percent)))
      return `Die Staffel ab ${minQuantity} Stück steht doppelt da.`;
    if (percent) {
      const tier = { minQuantity, percent: Number(percent[1]) };
      const problem = tierProblem(tier);
      if (problem) return problem;
      tiers.push(tier);
      continue;
    }
    const priceGross = parsePrice(m[2]!);
    if (priceGross === null)
      return `Staffel „${part.trim()}“ – bitte wie „10: 8,50“ oder „10: 5 %“ angeben.`;
    const problem = tierQuantityProblem(minQuantity);
    if (problem) return problem;
    tiers.push({ minQuantity, priceGross });
  }
  if (tiers.length > TIER_MAX_COUNT) return `Höchstens ${TIER_MAX_COUNT} Stufen je Zeile.`;
  return tiers.sort((a, b) => a.minQuantity - b.minQuantity);
}

/** Gegenstück zu `parseTiers`: „ab 10: 8,50; ab 50: 5 %“ – ohne „ab“ liest Excel eine Uhrzeit */
export function formatTiers(tiers: ParsedTier[]): string {
  return [...tiers]
    .sort((a, b) => a.minQuantity - b.minQuantity)
    .map((t) =>
      "percent" in t
        ? `ab ${t.minQuantity}: ${t.percent} %`
        : `ab ${t.minQuantity}: ${formatPriceInput(t.priceGross)}`,
    )
    .join("; ");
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

/** Staffel einer Position im Warenkorb; `applied` null = die Stufe macht den Preis (noch) nicht */
export interface LineTier {
  applied: TierOffer | null;
  next: NextTier | null;
}

/**
 * Hinweise im Warenkorb: angewandte Stufe und was bis zur nächsten fehlt. `show` formatiert feste
 * Preise (bei Nettogruppen netto).
 */
export function tierNotes(
  tier: LineTier | null,
  show: (gross: number) => string = formatPrice,
): { applied: string | null; next: string | null } {
  const describe = (t: TierOffer) =>
    t.percent ? `${t.percent} % günstiger` : `${show(t.price)} je Stück`;
  return {
    applied: tier?.applied ? `Staffelpreis: ${describe(tier.applied)}` : null,
    next: tier?.next
      ? `Noch ${tier.next.missing} Stück, dann ${describe(tier.next)} (ab ${tier.next.minQuantity} Stück)`
      : null,
  };
}
