import { formatPrice } from "./catalog-rules.js";
import { MAX_OFFER_PERCENT, offerPrice } from "./offer-rules.js";

/*
 * Restbestand (KI Automat, Len 29./30.12.): Haken „Restbestand für KI Automat“ und Prozent je
 * Artikel. Der Automat senkt den Preis dauerhaft und bewirbt ihn eine Woche mit Banner und Mail –
 * nur, wenn es in der Woche keine passende MHD-Charge gibt (MHD hat Vorrang).
 *
 * Anders als beim MHD gilt keine Ausnahme der Preisangabenverordnung: Wer mit der Senkung wirbt,
 * nennt den niedrigsten Preis der letzten 30 Tage, und der Rabatt rechnet sich von diesem Preis
 * (PAngV § 11 Abs. 1 und 3). Ohne Preisverlauf zählt der aktuelle Preis.
 */

export const REMNANT_DEFAULT_PERCENT = 30;
export const REMNANT_MAX_PERCENT = MAX_OFFER_PERCENT;
/** So lange nennt der Shop nach der Senkung den früheren Tiefstpreis */
export const REMNANT_NOTE_DAYS = 30;

/** Bezugspreis: niedrigster Preis der letzten 30 Tage, höchstens der aktuelle */
export function remnantReference(current: number, lowest30: number | undefined): number {
  return lowest30 === undefined ? current : Math.min(current, lowest30);
}

/** Neuer Preis: Bezugspreis minus Prozent, auf volle Cent abgerundet */
export function remnantPrice(current: number, lowest30: number | undefined, percent: number) {
  return offerPrice(remnantReference(current, lowest30), percent);
}

/** Rabatt in vollen Prozent, wie er sich aus Bezugspreis und Preis ergibt (abgerundet) */
export function remnantPercentOf(reference: number, price: number): number {
  if (reference <= 0 || price >= reference) return 0;
  return Math.floor(((reference - price) * 100) / reference);
}

/** Pflichttext an Preis, Banner und Mail */
export function remnantReason(percent: number, reference: number): string {
  return `Restposten: ${percent} % günstiger als der niedrigste Preis der letzten 30 Tage (${formatPrice(reference)})`;
}
