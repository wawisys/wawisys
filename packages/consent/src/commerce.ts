/*
 * E-Commerce-Ereignisse für die festen Dienste (Sprint K3). Der Shop meldet, was passiert –
 * Artikel angesehen, in den Warenkorb, Kasse begonnen, gekauft –, und jeder Dienst bekommt es in
 * seinem Format, aber nur mit Einwilligung in seine Kategorie und nur, wenn sein Skript geladen
 * ist. Keine personenbezogenen Daten: nur Artikelnummer, Name, Preis, Menge, Summe und bei Käufen
 * eine Bestellkennung zum Entdoppeln. Ohne Einwilligung wird verworfen, nicht nachgeholt.
 */

export type CommerceEventName = "view_item" | "add_to_cart" | "begin_checkout" | "purchase";

export interface CommerceItem {
  /** Artikelnummer (SKU) – dieselbe wie im Produktfeed */
  id: string;
  name: string;
  /** Stückpreis brutto in Cent */
  price: number;
  quantity: number;
}

export interface CommerceEvent {
  name: CommerceEventName;
  currency: string;
  items: CommerceItem[];
  /** Nur bei purchase: Kennung der Bestellung (keine Kundendaten) */
  transactionId?: string;
  /**
   * Nur einmal je Browser melden (Käufe – Neuladen zählt nicht doppelt). Gemerkt wird das erst,
   * wenn es mit Einwilligung gesendet wurde; ohne Einwilligung speichert der Shop nichts.
   */
  once?: string;
}

/** Dienst mit seiner Kategorie, wie der Shop ihn eingebunden hat */
export interface CommerceService {
  id: string;
  /** null = lädt ohne Einwilligung (Google „advanced“) – Ereignisse dann trotzdem nur mit */
  category: string | null;
  /**
   * Nur Google: Ads-Conversion beim Kauf (send_to „AW-…/Label“) – zusätzlich nur mit
   * Einwilligung in `category` (die Werbe-Kategorie)
   */
  adsConversion?: { sendTo: string; category: string };
}

type Fn = (...args: unknown[]) => void;
interface TrackingWindow {
  gtag?: Fn;
  fbq?: Fn;
  _paq?: unknown[][];
  ttq?: { track?: Fn };
  pintrk?: Fn;
  dataLayer?: unknown[];
  __wwsCommerce?: CommerceEvent[];
}

const euro = (cents: number) => Math.round(cents) / 100;
const total = (e: CommerceEvent) => euro(e.items.reduce((sum, i) => sum + i.price * i.quantity, 0));

/** Je Dienst: Ereignis in dessen Format senden; false = Dienst kennt dieses Ereignis nicht */
const SENDERS: Record<
  string,
  (w: TrackingWindow, e: CommerceEvent, s: CommerceService, has: (c: string) => boolean) => boolean
> = {
  google: (w, e, s, has) => {
    if (typeof w.gtag !== "function") return false;
    w.gtag("event", e.name, {
      currency: e.currency,
      value: total(e),
      ...(e.transactionId ? { transaction_id: e.transactionId } : {}),
      items: e.items.map((i) => ({
        item_id: i.id,
        item_name: i.name,
        price: euro(i.price),
        quantity: i.quantity,
      })),
    });
    // Ads-Conversion: Wert, Währung und Bestellnummer (entdoppelt bei Google), keine Kundendaten
    if (e.name === "purchase" && s.adsConversion && has(s.adsConversion.category))
      w.gtag("event", "conversion", {
        send_to: s.adsConversion.sendTo,
        value: total(e),
        currency: e.currency,
        transaction_id: e.transactionId ?? "",
      });
    return true;
  },
  // Tag Manager: Ereignisse im GA4-Format in den dataLayer – die Tags im Container greifen sie ab
  gtm: (w, e) => {
    if (!Array.isArray(w.dataLayer)) return false;
    w.dataLayer.push({ ecommerce: null });
    w.dataLayer.push({
      event: e.name,
      ecommerce: {
        currency: e.currency,
        value: total(e),
        ...(e.transactionId ? { transaction_id: e.transactionId } : {}),
        items: e.items.map((i) => ({
          item_id: i.id,
          item_name: i.name,
          price: euro(i.price),
          quantity: i.quantity,
        })),
      },
    });
    return true;
  },
  meta: (w, e) => {
    if (typeof w.fbq !== "function") return false;
    const name = {
      view_item: "ViewContent",
      add_to_cart: "AddToCart",
      begin_checkout: "InitiateCheckout",
      purchase: "Purchase",
    }[e.name];
    w.fbq(
      "track",
      name,
      {
        content_type: "product",
        content_ids: e.items.map((i) => i.id),
        contents: e.items.map((i) => ({ id: i.id, quantity: i.quantity })),
        value: total(e),
        currency: e.currency,
      },
      e.transactionId ? { eventID: `wws-${e.transactionId}` } : undefined,
    );
    return true;
  },
  matomo: (w, e) => {
    // Matomo kennt Warenkorb und Bestellung; Ansicht und Kassenbeginn nicht sinnvoll nachträglich
    if (!Array.isArray(w._paq) || (e.name !== "add_to_cart" && e.name !== "purchase")) return false;
    for (const i of e.items)
      w._paq.push(["addEcommerceItem", i.id, i.name, "", euro(i.price), i.quantity]);
    if (e.name === "add_to_cart") w._paq.push(["trackEcommerceCartUpdate", total(e)]);
    else w._paq.push(["trackEcommerceOrder", e.transactionId ?? "", total(e)]);
    return true;
  },
  tiktok: (w, e) => {
    if (typeof w.ttq?.track !== "function") return false;
    const name = {
      view_item: "ViewContent",
      add_to_cart: "AddToCart",
      begin_checkout: "InitiateCheckout",
      purchase: "CompletePayment",
    }[e.name];
    w.ttq.track(name, {
      content_type: "product",
      contents: e.items.map((i) => ({
        content_id: i.id,
        content_name: i.name,
        quantity: i.quantity,
        price: euro(i.price),
      })),
      value: total(e),
      currency: e.currency,
    });
    return true;
  },
  pinterest: (w, e) => {
    // Pinterest: „checkout“ ist der Kauf; einen Kassenbeginn gibt es nicht
    if (typeof w.pintrk !== "function" || e.name === "begin_checkout") return false;
    const name = { view_item: "pagevisit", add_to_cart: "addtocart", purchase: "checkout" }[e.name];
    w.pintrk("track", name, {
      value: total(e),
      currency: e.currency,
      order_quantity: e.items.reduce((n, i) => n + i.quantity, 0),
      ...(e.transactionId ? { order_id: e.transactionId } : {}),
      line_items: e.items.map((i) => ({
        product_id: i.id,
        product_name: i.name,
        product_price: euro(i.price),
        product_quantity: i.quantity,
      })),
    });
    return true;
  },
};

/**
 * Ereignis an alle Dienste mit Einwilligung senden. `has` fragt die Einwilligung ab (aus dem
 * ConsentProvider). Gibt die Dienste zurück, die es bekommen haben.
 */
export function sendCommerceEvent(
  event: CommerceEvent,
  services: CommerceService[],
  has: (category: string) => boolean,
  w: TrackingWindow = globalThis as unknown as TrackingWindow,
): string[] {
  const sent: string[] = [];
  for (const s of services) {
    // Auch Google „advanced“ (ohne Kategorie): Ereignisse nur mit Einwilligung in Statistik
    const category = s.category ?? "statistics";
    if (!has(category)) continue;
    const send = SENDERS[s.id];
    if (send?.(w, event, s, has)) sent.push(s.id);
  }
  return sent;
}

export const COMMERCE_EVENT = "wws:commerce";

/** Vom Shop aufgerufen: Ereignis melden (wartet, bis der Empfänger im Layout bereit ist) */
export function dispatchCommerceEvent(event: CommerceEvent): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as TrackingWindow;
  (w.__wwsCommerce ??= []).push(event);
  window.dispatchEvent(new Event(COMMERCE_EVENT));
}

/** Für den Empfänger: wartende Ereignisse abholen */
export function takeCommerceEvents(): CommerceEvent[] {
  if (typeof window === "undefined") return [];
  const w = window as unknown as TrackingWindow;
  const events = w.__wwsCommerce ?? [];
  w.__wwsCommerce = [];
  return events;
}
