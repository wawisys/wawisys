import { formatBestBefore } from "./batch-rules.js";
import { formatPrice } from "./catalog-rules.js";
import { offerPrice } from "./offer-rules.js";

/*
 * Befristeter Rabatt auf einen Artikel (Sprint M19, Len 31.12.): Rabatt in Prozent mit Start und
 * Ende, danach gilt ohne Zutun wieder der normale Preis. Marktplätze behalten den normalen Preis,
 * außer die Firma überträgt Rabatte dorthin (Sprint N12). Wie beim Restposten rechnet sich der Rabatt vom niedrigsten Preis der letzten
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

/** Rabattaktion (Sprint M20): Pflichttext ohne einzelnen Preis – der steht an jedem Artikel */
export function promotionReason(percent: number): string {
  return `Angebot: ${percent} % günstiger als der jeweils niedrigste Preis der letzten 30 Tage`;
}

/** So viele Artikel passen höchstens in eine Aktion; beim Ankreuzen in der Artikelliste weniger */
export const PROMOTION_MAX_PRODUCTS = 2000;
export const PROMOTION_MAX_SELECTION = 100;
export const PROMOTION_TITLE_MAX = 80;
export const PROMOTION_SELECTION_TITLE = "ausgewählte Artikel";

export const articleCount = (n: number) => `${n.toLocaleString("de-DE")} Artikel`;

/** Warum Artikel nicht in die Aktion kommen; der erste zutreffende Grund zählt */
export const PROMOTION_SKIP_LABELS = {
  inactive: "nicht aktiv",
  members: "nur für Mitglieder",
  subscription: "nur im Abo",
  offered: "schon im Angebot",
  stock: "ohne Bestand",
} as const;
export type PromotionSkip = keyof typeof PROMOTION_SKIP_LABELS;

/** „3 ohne Bestand, 1 schon im Angebot“; leer = alle dabei */
export function skippedText(skipped: Partial<Record<PromotionSkip, number>>): string {
  return (Object.keys(PROMOTION_SKIP_LABELS) as PromotionSkip[])
    .filter((key) => (skipped[key] ?? 0) > 0)
    .map((key) => `${skipped[key]} ${PROMOTION_SKIP_LABELS[key]}`)
    .join(", ");
}

/** „Angebot bis 15.01.2027“ */
export function saleUntil(endsOn: string): string {
  return `Angebot bis ${formatBestBefore(endsOn)}`;
}
