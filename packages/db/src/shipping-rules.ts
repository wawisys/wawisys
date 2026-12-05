import { renewalShipping } from "./subscription-rules.js";

/*
 * Versand und Warenkorb-Summen ohne Datenbank (Sprint C2). Beträge in Cent. Auch im Browser
 * nutzbar (Export "@wawisys/db/shipping").
 */

export { formatPriceInput } from "./catalog-rules.js";

export interface ZoneRule {
  id: string;
  name: string;
  countries: string[];
  price: number;
  freeFrom: number | null;
  /** Versand je Abo-Lieferung (Sprint S1); null oder fehlt = wie `price`/`freeFrom` */
  subscriptionPrice?: number | null;
}

export function zoneForCountry<Z extends ZoneRule>(zones: Z[], country: string): Z | null {
  return zones.find((z) => z.countries.includes(country)) ?? null;
}

export interface CartTotals {
  /** Waren plus Einrichtungsgebühren */
  subtotal: number;
  /** Einrichtungsgebühren der Abo-Pläne (je Plan einmal), in `subtotal` enthalten */
  setupFees: number;
  /** null = in dieses Land wird nicht versendet */
  shipping: number | null;
  total: number | null;
  /** Fehlender Betrag bis zum kostenlosen Versand; null = keine Schwelle oder schon erreicht */
  missingForFree: number | null;
  freeFrom: number | null;
  /** Prepaid (S7): Versand der weiteren Lieferungen des Blocks, in `shipping` enthalten */
  prepaidShipping: number;
}

/** Was die Summen von einem Abo-Plan brauchen */
export interface CartPlanRule {
  id: string;
  shipping: "normal" | "first_only" | "free";
  setupFee: number;
  prepaid?: { deliveries: number } | null;
}

/**
 * Summen des Korbs bzw. der ersten Bestellung. Abo-Positionen (Sprint S2): Einrichtungsgebühr je
 * Plan einmal. Besteht der Korb nur aus Abo-Positionen, gilt der Abo-Versand der Zone, und sind
 * alle Pläne „Versand gratis“, kostet er nichts. Sobald ein Einmalkauf dabei ist, zählt der
 * normale Versand – das Paket geht ohnehin raus. Positionen ohne Versand (`ships: false`, S8)
 * zählen für den Versand nicht; ohne versendete Position kostet er nichts, auch ohne Zone.
 */
export function cartTotals(
  items: {
    priceGross: number;
    quantity: number;
    plan?: CartPlanRule | null;
    ships?: boolean;
  }[],
  zone: ZoneRule | null,
): CartTotals {
  const goods = items.reduce((sum, i) => sum + i.priceGross * i.quantity, 0);
  const plans = new Map<string, CartPlanRule>();
  for (const i of items) if (i.plan) plans.set(i.plan.id, i.plan);
  const setupFees = [...plans.values()].reduce((sum, p) => sum + p.setupFee, 0);
  const subtotal = goods + setupFees;
  const none = { setupFees, missingForFree: null, freeFrom: null, prepaidShipping: 0 };
  const shipped = items.filter((i) => i.ships !== false);
  if (items.length > 0 && shipped.length === 0)
    return { subtotal, shipping: 0, total: subtotal, ...none };
  if (!zone) return { subtotal, shipping: null, total: null, ...none };
  // Prepaid (S7): Das Paket dieser Bestellung enthält eine Lieferung des Blocks – für die
  // Versandgrenze zählt nur sie; die weiteren Lieferungen kosten je den Abo-Versand
  let parcel = shipped.reduce((sum, i) => sum + i.priceGross * i.quantity, 0);
  let prepaidShipping = 0;
  for (const plan of plans.values()) {
    const count = plan.prepaid?.deliveries;
    if (!count) continue;
    const block = shipped
      .filter((i) => i.plan?.id === plan.id)
      .reduce((sum, i) => sum + i.priceGross * i.quantity, 0);
    if (block === 0) continue;
    const each = Math.round(block / count);
    parcel -= block - each;
    prepaidShipping += (count - 1) * renewalShipping(plan.shipping, zone, each);
  }
  const withPrepaid = (shipping: number) => ({
    subtotal,
    setupFees,
    shipping: shipping + prepaidShipping,
    total: subtotal + shipping + prepaidShipping,
    prepaidShipping,
  });
  const shippedPlans = new Map<string, CartPlanRule>();
  for (const i of shipped) if (i.plan) shippedPlans.set(i.plan.id, i.plan);
  const onlySubscriptions = shipped.every((i) => i.plan);
  if (onlySubscriptions) {
    const free = [...shippedPlans.values()].every((p) => p.shipping === "free");
    const special = zone.subscriptionPrice ?? null;
    if (free || special !== null) {
      return { ...withPrepaid(free ? 0 : special!), missingForFree: null, freeFrom: null };
    }
  }
  const free = zone.freeFrom !== null && parcel >= zone.freeFrom;
  const shipping = goods === 0 || free ? 0 : zone.price;
  return {
    ...withPrepaid(shipping),
    missingForFree: zone.freeFrom !== null && !free ? zone.freeFrom - parcel : null,
    freeFrom: zone.freeFrom,
  };
}

/** Länder, die im Admin wählbar sind (Versand innerhalb Europas, erweiterbar) */
export const SHIPPING_COUNTRIES = {
  DE: "Deutschland",
  AT: "Österreich",
  CH: "Schweiz",
  LI: "Liechtenstein",
  LU: "Luxemburg",
  NL: "Niederlande",
  BE: "Belgien",
  FR: "Frankreich",
  IT: "Italien",
  ES: "Spanien",
  PT: "Portugal",
  DK: "Dänemark",
  SE: "Schweden",
  FI: "Finnland",
  PL: "Polen",
  CZ: "Tschechien",
  SK: "Slowakei",
  SI: "Slowenien",
  HU: "Ungarn",
  IE: "Irland",
} as const;

export type ShippingCountry = keyof typeof SHIPPING_COUNTRIES;

export function isShippingCountry(code: string): code is ShippingCountry {
  return Object.hasOwn(SHIPPING_COUNTRIES, code);
}
