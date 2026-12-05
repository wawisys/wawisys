import { describe, expect, it } from "vitest";
import { detectSubscriptionSource, suggestSubscriptionMapping } from "./subscription-fields.js";
import { buildSubscriptions, parseDay, parseInterval, parsePrice } from "./subscriptions.js";

describe("Werte lesen", () => {
  it("Intervalle in allen Schreibweisen", () => {
    expect(parseInterval("month", "")).toEqual({ unit: "month", count: 1 });
    expect(parseInterval("week", "2")).toEqual({ unit: "week", count: 2 });
    expect(parseInterval("every 2 months", "")).toEqual({ unit: "month", count: 2 });
    expect(parseInterval("alle 4 Wochen", "")).toEqual({ unit: "week", count: 4 });
    expect(parseInterval("WEEKS", "6")).toEqual({ unit: "week", count: 6 });
    expect(parseInterval("P3M", "")).toEqual({ unit: "month", count: 3 });
    expect(parseInterval("monatlich", "")).toEqual({ unit: "month", count: 1 });
    expect(parseInterval("fortnight", "")).toBeNull();
    expect(parseInterval("week", "60")).toBeNull();
  });

  it("Datum: ISO, mit Uhrzeit in Berliner Zeit, deutsch", () => {
    expect(parseDay("2026-12-03")).toBe("2026-12-03");
    expect(parseDay("2026-12-03T23:30:00Z")).toBe("2026-12-04");
    expect(parseDay("2026-12-03 10:00:00")).toBe("2026-12-03");
    expect(parseDay("3.12.2026")).toBe("2026-12-03");
    expect(parseDay("12/03/2026")).toBeNull();
    expect(parseDay("")).toBeNull();
  });

  it("Preise mit Komma, Punkt und Währung", () => {
    expect(parsePrice("19,99")).toBe(1999);
    expect(parsePrice("19.99")).toBe(1999);
    expect(parsePrice("€ 1.234,56")).toBe(123456);
    expect(parsePrice("1,234.56 EUR")).toBe(123456);
    expect(parsePrice("abc")).toBeNull();
  });
});

describe("Quellen erkennen", () => {
  it("Recharge, Appstle, Stripe, Seal an typischen Spalten", () => {
    expect(
      detectSubscriptionSource(["subscription_id", "customer_email", "next_charge_scheduled_at"]),
    ).toBe("recharge");
    expect(detectSubscriptionSource(["Contract ID", "Billing Policy Interval"])).toBe("appstle");
    expect(detectSubscriptionSource(["id", "Current Period End (UTC)"])).toBe("stripe");
    expect(detectSubscriptionSource(["Subscription ID", "Next order date"])).toBe("seal");
    expect(detectSubscriptionSource(["Nummer", "Mail"])).toBeNull();
  });

  it("Recharge-Spalten werden zugeordnet – Lieferintervall, nicht Abbuchung", () => {
    const headers = [
      "subscription_id",
      "customer_email",
      "status",
      "next_charge_scheduled_at",
      "order_interval_unit",
      "order_interval_frequency",
      "charge_interval_frequency",
      "sku",
      "quantity",
      "price",
      "shipping_first_name",
      "shipping_last_name",
      "shipping_address1",
      "shipping_zip",
      "shipping_city",
      "shipping_country_code",
    ];
    const m = suggestSubscriptionMapping(headers);
    expect(m).toMatchObject({
      id: 0,
      email: 1,
      status: 2,
      nextDate: 3,
      intervalUnit: 4,
      intervalCount: 5,
      sku: 7,
      quantity: 8,
      price: 9,
      firstName: 10,
      lastName: 11,
      street: 12,
      postalCode: 13,
      city: 14,
      country: 15,
    });
  });
});

describe("Abos bauen", () => {
  const headers = [
    "Subscription ID",
    "Status",
    "Customer email",
    "First name",
    "Last name",
    "Shipping address1",
    "Shipping zip",
    "Shipping city",
    "Shipping country",
    "Next order date",
    "Billing interval",
    "Billing interval frequency",
    "SKU",
    "Quantity",
    "Price",
  ];
  const mapping = suggestSubscriptionMapping(headers);
  const row = (
    id: string,
    status: string,
    sku: string,
    extra: Partial<Record<string, string>> = {},
  ) =>
    headers.map(
      (h) =>
        extra[h] ??
        {
          "Subscription ID": id,
          Status: status,
          "Customer email": `Kunde${id}@Example.com`,
          "First name": "Erika",
          "Last name": "Muster",
          "Shipping address1": "Hauptstr. 1",
          "Shipping zip": "10115",
          "Shipping city": "Berlin",
          "Shipping country": "Germany",
          "Next order date": "2026-12-03",
          "Billing interval": "week",
          "Billing interval frequency": "4",
          SKU: sku,
          Quantity: "2",
          Price: "13,41",
        }[h]!,
    );

  it("gruppiert Positionen, überspringt beendete, meldet Fehler mit Zeile", () => {
    const built = buildSubscriptions(
      [
        row("1", "ACTIVE", "A"),
        row("1", "ACTIVE", "B", { Quantity: "1" }),
        row("2", "cancelled", "A"),
        row("3", "PAUSED", "A", { "Next order date": "" }),
        row("4", "active", "A", { "Billing interval": "fortnight" }),
        row("5", "active", "A", { "Customer email": "kaputt" }),
      ],
      mapping,
      "seal",
    );
    expect(built.skipped).toBe(1);
    expect(built.items.map((i) => i.ref)).toEqual(["seal:1", "seal:3"]);
    const [first, paused] = built.items;
    expect(first).toMatchObject({
      email: "kunde1@example.com",
      status: "active",
      nextDay: "2026-12-03",
      intervalUnit: "week",
      intervalCount: 4,
      address: { name: "Erika Muster", country: "DE", postalCode: "10115" },
      mollie: null,
    });
    expect(first!.lines).toEqual([
      { sku: "A", product: null, quantity: 2, price: 1341 },
      { sku: "B", product: null, quantity: 1, price: 1341 },
    ]);
    expect(paused).toMatchObject({ status: "paused", nextDay: null });
    expect(built.problems).toEqual([
      { row: 6, message: "Intervall „fortnight 4“ lässt sich nicht lesen." },
      { row: 7, message: "E-Mail „kaputt“ ist ungültig." },
    ]);
  });

  it("Mollie-Mandat nur mit Kunde und richtigen Präfixen", () => {
    const withMollie = [...headers, "mollie_customer_id", "mollie_mandate_id"];
    const m = suggestSubscriptionMapping(withMollie);
    const built = buildSubscriptions(
      [
        [...row("1", "active", "A"), "cst_abc123", "mdt_xyz789"],
        [...row("2", "active", "A"), "", "mdt_xyz789"],
        [...row("3", "active", "A"), "cst_abc", "pi_123"],
      ],
      m,
      null,
    );
    expect(built.items).toHaveLength(1);
    expect(built.items[0]).toMatchObject({
      ref: "csv:1",
      mollie: { customerId: "cst_abc123", mandateId: "mdt_xyz789" },
    });
    expect(built.problems.map((p) => p.row)).toEqual([3, 4]);
  });
});
