import { render } from "@testing-library/react";
import { CommerceEvent, CommerceTracker, ConsentProvider } from "../src/react";
import { defaultConsentConfig, toPublicConfig } from "../src/schema";
import {
  dispatchCommerceEvent,
  sendCommerceEvent,
  takeCommerceEvents,
  type CommerceEvent as Event,
  type CommerceService,
} from "../src/commerce";

const SERVICES: CommerceService[] = [
  { id: "google", category: "statistics" },
  { id: "meta", category: "marketing" },
  { id: "matomo", category: "statistics" },
  { id: "tiktok", category: "marketing" },
  { id: "pinterest", category: "marketing" },
];

const cart: Event = {
  name: "add_to_cart",
  currency: "EUR",
  items: [{ id: "TEE-1", name: "Earl Grey", price: 1290, quantity: 2 }],
};

function fakeWindow() {
  const calls: Record<string, unknown[][]> = { gtag: [], fbq: [], ttq: [], pintrk: [] };
  return {
    calls,
    w: {
      gtag: (...a: unknown[]) => calls.gtag!.push(a),
      fbq: (...a: unknown[]) => calls.fbq!.push(a),
      _paq: [] as unknown[][],
      ttq: { track: (...a: unknown[]) => calls.ttq!.push(a) },
      pintrk: (...a: unknown[]) => calls.pintrk!.push(a),
    },
  };
}

describe("E-Commerce-Ereignisse (K3)", () => {
  it("Kauf mit Ads-Conversion: nur mit Einwilligung in die Werbe-Kategorie", () => {
    const google: CommerceService = {
      id: "google",
      category: "statistics",
      adsConversion: { sendTo: "AW-1/abc", category: "marketing" },
    };
    const purchase: Event = { ...cart, name: "purchase", transactionId: "1042" };
    const statsOnly = fakeWindow();
    sendCommerceEvent(purchase, [google], (c) => c === "statistics", statsOnly.w);
    expect(statsOnly.calls.gtag!.map((c) => c[1])).toEqual(["purchase"]);

    const both = fakeWindow();
    sendCommerceEvent(purchase, [google], () => true, both.w);
    expect(both.calls.gtag![1]).toEqual([
      "event",
      "conversion",
      { send_to: "AW-1/abc", value: 25.8, currency: "EUR", transaction_id: "1042" },
    ]);

    const browsing = fakeWindow();
    sendCommerceEvent(cart, [google], () => true, browsing.w);
    expect(browsing.calls.gtag!.map((c) => c[1])).toEqual(["add_to_cart"]);
  });

  it("ohne Einwilligung bekommt kein Dienst etwas", () => {
    const { w, calls } = fakeWindow();
    expect(sendCommerceEvent(cart, SERVICES, () => false, w)).toEqual([]);
    expect(Object.values(calls).flat()).toEqual([]);
    expect(w._paq).toEqual([]);
  });

  it("nur die Dienste der eingewilligten Kategorie, je in ihrem Format", () => {
    const { w, calls } = fakeWindow();
    const sent = sendCommerceEvent(cart, SERVICES, (c) => c === "statistics", w);
    expect(sent).toEqual(["google", "matomo"]);
    expect(calls.gtag![0]).toEqual([
      "event",
      "add_to_cart",
      {
        currency: "EUR",
        value: 25.8,
        items: [{ item_id: "TEE-1", item_name: "Earl Grey", price: 12.9, quantity: 2 }],
      },
    ]);
    expect(w._paq).toEqual([
      ["addEcommerceItem", "TEE-1", "Earl Grey", "", 12.9, 2],
      ["trackEcommerceCartUpdate", 25.8],
    ]);
    expect(calls.fbq).toEqual([]);
  });

  it("Kauf: Bestellkennung zum Entdoppeln; Pinterest ohne Kassenbeginn, Matomo ohne Ansicht", () => {
    const { w, calls } = fakeWindow();
    const purchase: Event = { ...cart, name: "purchase", transactionId: "1042" };
    expect(sendCommerceEvent(purchase, SERVICES, () => true, w)).toEqual([
      "google",
      "meta",
      "matomo",
      "tiktok",
      "pinterest",
    ]);
    expect(calls.fbq![0]![3]).toEqual({ eventID: "wws-1042" });
    expect(calls.ttq![0]![0]).toBe("CompletePayment");
    expect(calls.pintrk![0]!.slice(0, 2)).toEqual(["track", "checkout"]);
    expect(w._paq.at(-1)).toEqual(["trackEcommerceOrder", "1042", 25.8]);

    const { w: w2 } = fakeWindow();
    expect(
      sendCommerceEvent({ ...cart, name: "begin_checkout" }, SERVICES, () => true, w2),
    ).not.toContain("pinterest");
    expect(
      sendCommerceEvent({ ...cart, name: "view_item" }, SERVICES, () => true, w2),
    ).not.toContain("matomo");
  });

  it("Dienst ohne geladenes Skript wird übersprungen", () => {
    expect(sendCommerceEvent(cart, SERVICES, () => true, {})).toEqual([]);
  });

  it("Warteschlange: gemeldet vor dem Empfänger, danach abgeholt", () => {
    takeCommerceEvents();
    dispatchCommerceEvent(cart);
    expect(takeCommerceEvents()).toEqual([cart]);
    expect(takeCommerceEvents()).toEqual([]);
  });

  it("Kauf nur einmal je Browser – gemerkt nur, wenn mit Einwilligung gesendet", () => {
    localStorage.clear();
    const pub = toPublicConfig(defaultConsentConfig());
    // Nur Ereignisse zählen – die Runtime ruft gtag auch für den Consent Mode auf
    const events: unknown[][] = [];
    (window as unknown as { gtag: unknown }).gtag = (...a: unknown[]) => {
      if (a[0] === "event") events.push(a);
    };
    const purchase: Event = { ...cart, name: "purchase", transactionId: "7", once: "order-7" };
    const page = () => (
      <ConsentProvider config={pub} logUrl={null}>
        <CommerceTracker services={[{ id: "google", category: "statistics" }]} />
        <CommerceEvent event={purchase} />
      </ConsentProvider>
    );

    // Ohne Einwilligung: nichts gesendet, nichts gespeichert
    document.cookie = "wws_consent=; Max-Age=0; Path=/";
    const first = render(page());
    expect(events).toEqual([]);
    expect(localStorage.getItem("wws_ce_order-7")).toBeNull();
    first.unmount();

    // Mit Einwilligung: einmal, beim Neuladen nicht noch einmal
    const stored = {
      v: pub.general.version,
      id: "a".repeat(32),
      t: Date.now(),
      c: { statistics: true },
    };
    document.cookie = `wws_consent=${encodeURIComponent(JSON.stringify(stored))}; Path=/`;
    render(page()).unmount();
    expect(events).toHaveLength(1);
    expect(events[0]![1]).toBe("purchase");
    expect(localStorage.getItem("wws_ce_order-7")).toBe("1");
    render(page()).unmount();
    expect(events).toHaveLength(1);
  });

  it("Tag Manager: Ereignis im GA4-Format in den dataLayer, vorher ecommerce geleert", () => {
    const dataLayer: unknown[] = [];
    const sent = sendCommerceEvent(
      { ...cart, name: "purchase", transactionId: "B-1001" },
      [{ id: "gtm", category: "marketing" }],
      (c) => c === "marketing",
      { dataLayer },
    );
    expect(sent).toEqual(["gtm"]);
    expect(dataLayer).toEqual([
      { ecommerce: null },
      {
        event: "purchase",
        ecommerce: {
          currency: "EUR",
          value: 25.8,
          transaction_id: "B-1001",
          items: [{ item_id: "TEE-1", item_name: "Earl Grey", price: 12.9, quantity: 2 }],
        },
      },
    ]);
    // Ohne Einwilligung oder ohne geladenen Container: nichts
    expect(
      sendCommerceEvent(cart, [{ id: "gtm", category: "marketing" }], () => false, {
        dataLayer: [],
      }),
    ).toEqual([]);
    expect(sendCommerceEvent(cart, [{ id: "gtm", category: "marketing" }], () => true, {})).toEqual(
      [],
    );
  });
});
