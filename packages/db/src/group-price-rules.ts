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

/** Bester Einmalkauf-Preis aus Liste, Mitgliederrabatt und Gruppe */
export function oneTimePrice(
  listPrice: number,
  variantId: string,
  memberPercent: number | null,
  group: Pick<PriceGroup, "percent" | "prices"> | null,
): number {
  let price = listPrice;
  if (memberPercent) price = Math.min(price, discounted(listPrice, memberPercent));
  if (group) price = Math.min(price, groupUnitPrice(listPrice, variantId, group));
  return price;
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
