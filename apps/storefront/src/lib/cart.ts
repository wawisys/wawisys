import { cookies } from "next/headers";
import {
  cartTotals,
  getCart,
  listShippingZones,
  plansForVariant,
  quoteDiscount,
  SHIPPING_COUNTRIES,
  withTenant,
  zoneForCountry,
  type CartLine,
  type CartTotals,
  type Membership,
  type PriceGroup,
} from "@wawisys/db";
import { describeDiscountCode } from "@wawisys/db/discounts";
import { offerReason } from "@wawisys/db/offers";
import { saleReason, saleUntil } from "@wawisys/db/sale";
import { describeDiscount, describeSchedule } from "@wawisys/db/subscriptions";
import { db } from "./db";
import type { Front } from "./front";

/*
 * Warenkorb im Shop. Im Browser liegt nur die zufällige Korb-ID in einem httpOnly-Cookie –
 * technisch notwendig, daher ohne Einwilligung zulässig. Der Name enthält die Shop-ID, damit sich
 * Shops lokal (alle unter localhost) nicht in die Quere kommen.
 */

export function cartCookieName(shopId: string): string {
  return `wws_cart_${shopId.slice(0, 8)}`;
}

export const CART_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

export type CartViewLine = CartLine & {
  /** Eindeutig je Position: Variante plus Abo-Plan */
  key: string;
  problem: string | null;
  /** „Im Abo: alle 4 Wochen“; null beim Einmalkauf */
  subscription: string | null;
  /** Angebot je Charge: „20 % günstiger, weil das MHD am … abläuft“; null = normale Ware */
  offerNote: string | null;
  /** Wählbare Abos dieser Variante (Intervall im Warenkorb ändern); leer beim Einmalkauf */
  planOptions: { id: string; label: string }[];
};

export interface CartView {
  lines: CartViewLine[];
  country: string;
  countries: { code: string; name: string }[];
  zoneName: string | null;
  /** Geht ein Paket raus? Nein, wenn keine Position versendet wird (S8, Mitgliedschaft) */
  ships: boolean;
  totals: CartTotals;
  count: number;
  /** Mitgliederrabatt auf Einmalkäufe in Prozent (S8); null = kein Mitglied */
  memberPercent: number | null;
  /** Kundengruppe (B2B-Preise, C12): Name und ob netto angezeigt wird; null = keine */
  priceGroup: { name: string; showNet: boolean } | null;
  /**
   * Rabattcode (P2): eingegeben und ob er gilt. `totals.shipping` und `totals.total` sind schon
   * mit Rabatt gerechnet; `amount` ist der Nachlass auf die Waren.
   */
  discount: {
    code: string;
    problem: string | null;
    amount: number;
    freeShipping: boolean;
    label: string | null;
    /** Abo im Korb: gilt der Code auch für Folgelieferungen? Satz für die Abo-Bedingungen */
    subscription: string | null;
  } | null;
}

/**
 * Korb des Besuchers als Anzeige-Daten (leer, wenn es keinen gibt). `member` aus shopMember –
 * hier nicht selbst geladen, weil lib/portal dieses Modul braucht.
 */
export async function loadCartView(
  front: Front,
  member: Membership | null = null,
  /** Kundengruppe der angemeldeten Adresse (C12) */
  group: PriceGroup | null = null,
): Promise<CartView> {
  const cartId = (await cookies()).get(cartCookieName(front.shop.shopId))?.value;
  return withTenant(db, front.shop.tenantId, async (tx) => {
    const cart =
      cartId && /^[0-9a-f-]{36}$/.test(cartId)
        ? await getCart(tx, cartId, front.shop.shopId, member, group)
        : null;
    const zones = await listShippingZones(tx);
    const country = cart?.country ?? zones[0]?.countries[0] ?? "DE";
    const options = new Map<string, CartViewLine["planOptions"]>();
    for (const l of cart?.lines ?? []) {
      if (!l.plan || options.has(l.variantId)) continue;
      options.set(
        l.variantId,
        (await plansForVariant(tx, l.variantId)).map((p) => ({
          id: p.id,
          label: planLabel(p),
        })),
      );
    }
    const lines = (cart?.lines ?? []).map((l): CartViewLine => ({
      ...l,
      key: `${l.variantId}:${l.sellingPlanId ?? ""}:${l.offer?.id ?? ""}`,
      // Angebot je Charge: „beendet“ bzw. „Preis geändert“ vor „ausverkauft“ – der Kunde soll
      // sehen, was er tun kann
      problem: !l.available
        ? "Nicht mehr erhältlich"
        : l.offer?.problem
          ? l.subscriptionProblem
          : l.stock <= 0
            ? "Ausverkauft"
            : l.quantity > l.stock
              ? `Nur noch ${l.stock} verfügbar`
              : l.subscriptionProblem,
      offerNote: l.offer?.bestBefore
        ? offerReason(l.offer.percent, l.offer.bestBefore)
        : // Befristeter Rabatt (Sprint M19)
          l.sale
          ? `${saleUntil(l.sale.endsOn)} · ${saleReason(l.sale.percent, l.sale.reference)}`
          : null,
      subscription: l.plan
        ? l.plan.prepaid
          ? `Im Abo: ${l.plan.prepaid.deliveries} Lieferungen ${describeSchedule(l.plan)}, vorab bezahlt`
          : `Im Abo: ${describeSchedule(l.plan)}`
        : null,
      planOptions: l.plan ? (options.get(l.variantId) ?? []) : [],
    }));
    const orderable = lines.filter((l) => !l.problem);
    const zone = zoneForCountry(zones, country);
    let totals = cartTotals(orderable, zone);
    // Rabattcode (P2): auf Waren und Einrichtungsgebühren wie in der Bestellung
    let discount: CartView["discount"] = null;
    if (cart?.discountCode && orderable.length > 0) {
      const quote = await quoteDiscount(tx, cart.discountCode, [
        ...orderable.map((l) => l.priceGross * l.quantity),
        totals.setupFees,
      ]);
      const applied = quote.applied;
      discount = {
        code: quote.input,
        problem: quote.problem,
        amount: applied?.discount ?? 0,
        freeShipping: Boolean(applied?.freeShipping),
        label: quote.code ? describeDiscountCode(quote.code) : null,
        subscription: quote.code ? subscriptionNote(quote.code) : null,
      };
      if (applied) {
        const shipping = applied.freeShipping && totals.shipping !== null ? 0 : totals.shipping;
        totals = {
          ...totals,
          shipping,
          total: shipping === null ? null : totals.subtotal + shipping - applied.discount,
          missingForFree: applied.freeShipping ? null : totals.missingForFree,
        };
      }
    } else if (cart?.discountCode) {
      discount = {
        code: cart.discountCode,
        problem: null,
        amount: 0,
        freeShipping: false,
        label: null,
        subscription: null,
      };
    }
    const codes = [...new Set(zones.flatMap((z) => z.countries))];
    return {
      lines,
      country,
      countries: codes.map((code) => ({
        code,
        name: SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code,
      })),
      zoneName: zone?.name ?? null,
      ships: lines.length === 0 || lines.some((l) => l.ships),
      totals,
      discount,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      memberPercent: member?.percent ?? null,
      // Kleinunternehmer (§ 19 UStG) haben keine Umsatzsteuer – dort gibt es kein Netto
      priceGroup: group
        ? { name: group.name, showNet: group.showNet && !front.smallBusiness }
        : null,
    };
  });
}

/** Was der Rabattcode für ein Abo bedeutet (P2 Schritt 2) – steht bei den Abo-Bedingungen */
function subscriptionNote(code: {
  code: string;
  kind: string;
  value: number;
  subscriptionScope: string;
  subscriptionDeliveries: number | null;
}): string {
  if (code.kind !== "percent" || code.subscriptionScope === "first")
    return `Rabattcode ${code.code} gilt nur für diese erste Bestellung, nicht für die Folgelieferungen.`;
  return code.subscriptionScope === "forever"
    ? `Rabattcode ${code.code}: ${code.value} % auch auf jede Folgelieferung.`
    : `Rabattcode ${code.code}: ${code.value} % auf die ersten ${code.subscriptionDeliveries} Lieferungen (diese eingeschlossen).`;
}

/** „Alle 4 Wochen · 10 %“ – Intervall und Rabatt eines Plans für Auswahllisten */
export function planLabel(plan: {
  intervalUnit: Parameters<typeof describeSchedule>[0]["intervalUnit"];
  intervalCount: number;
  discount: Parameters<typeof describeDiscount>[0];
  fixed?: Parameters<typeof describeSchedule>[0]["fixed"];
  prepaid?: { deliveries: number } | null;
}): string {
  const interval = describeSchedule(plan);
  const label =
    (plan.prepaid ? `${plan.prepaid.deliveries} Lieferungen ` : "") +
    (plan.prepaid ? interval : interval.charAt(0).toUpperCase() + interval.slice(1));
  return plan.discount.type === "none" ? label : `${label} · ${describeDiscount(plan.discount)}`;
}
