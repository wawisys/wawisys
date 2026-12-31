import { formatBestBefore } from "./batch-rules.js";
import { formatPrice } from "./catalog-rules.js";
import { offerPrice } from "./offer-rules.js";

/*
 * Befristeter Rabatt auf einen Artikel (Sprint M19, Len 31.12.): Rabatt in Prozent mit Start und
 * Ende, danach gilt ohne Zutun wieder der normale Preis. Nur im eigenen Shop – Marktplätze behalten
 * den normalen Preis. Wie beim Restposten rechnet sich der Rabatt vom niedrigsten Preis der letzten
 * 30 Tage (PAngV § 11 Abs. 1 und 3), und frühere Rabatte zählen dabei mit.
 */

export const SALE_DEFAULT_PERCENT = 20;

/** Bezugspreis: niedrigster Preis der letzten 30 Tage, höchstens der aktuelle */
export function saleReference(current: number, lowest30: number | undefined): number {
  return lowest30 === undefined ? current : Math.min(current, lowest30);
}

/** Rabattpreis: Bezugspreis minus Prozent, auf volle Cent abgerundet */
export function salePrice(current: number, lowest30: number | undefined, percent: number): number {
  return offerPrice(saleReference(current, lowest30), percent);
}

/** Pflichttext an Preis, Banner und Mail */
export function saleReason(percent: number, reference: number): string {
  return `Angebot: ${percent} % günstiger als der niedrigste Preis der letzten 30 Tage (${formatPrice(reference)})`;
}

/** „Angebot bis 15.01.2027“ */
export function saleUntil(endsOn: string): string {
  return `Angebot bis ${formatBestBefore(endsOn)}`;
}
