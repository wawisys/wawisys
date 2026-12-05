import { describe, expect, it } from "vitest";
import { cartTotals, zoneForCountry } from "./shipping-rules.js";

const de = { id: "de", name: "Deutschland", countries: ["DE"], price: 490, freeFrom: 5000 };
const eu = { id: "eu", name: "EU", countries: ["AT", "NL"], price: 990, freeFrom: null };

describe("Versand", () => {
  it("findet die Zone zum Land", () => {
    expect(zoneForCountry([de, eu], "NL")?.id).toBe("eu");
    expect(zoneForCountry([de, eu], "US")).toBeNull();
  });

  it("rechnet Pauschale, Gratis-Schwelle und fehlenden Betrag", () => {
    expect(cartTotals([{ priceGross: 1990, quantity: 2 }], de)).toEqual({
      subtotal: 3980,
      setupFees: 0,
      shipping: 490,
      total: 4470,
      missingForFree: 1020,
      freeFrom: 5000,
      prepaidShipping: 0,
    });
    expect(cartTotals([{ priceGross: 2500, quantity: 2 }], de)).toMatchObject({
      shipping: 0,
      total: 5000,
      missingForFree: null,
    });
    expect(cartTotals([{ priceGross: 2500, quantity: 2 }], eu)).toMatchObject({
      shipping: 990,
      missingForFree: null,
    });
  });

  it("leerer Korb kostet keinen Versand, fehlende Zone ergibt null", () => {
    expect(cartTotals([], de)).toMatchObject({ subtotal: 0, shipping: 0, total: 0 });
    expect(cartTotals([{ priceGross: 100, quantity: 1 }], null)).toMatchObject({
      shipping: null,
      total: null,
    });
  });

  it("Abo-Positionen: Einrichtungsgebühr je Plan einmal, Abo-Versand nur ohne Einmalkauf", () => {
    const monthly = { id: "m", shipping: "normal" as const, setupFee: 500 };
    const free = { id: "f", shipping: "free" as const, setupFee: 0 };
    const withSpecial = { ...de, subscriptionPrice: 290 };
    // Zwei Positionen im selben Plan: Gebühr einmal; Gratis-Schwelle nur auf die Waren
    expect(
      cartTotals(
        [
          { priceGross: 1000, quantity: 1, plan: monthly },
          { priceGross: 2000, quantity: 1, plan: monthly },
        ],
        withSpecial,
      ),
    ).toEqual({
      subtotal: 3500,
      setupFees: 500,
      shipping: 290,
      total: 3790,
      missingForFree: null,
      freeFrom: null,
      prepaidShipping: 0,
    });
    // Ohne Abo-Versand in der Zone gilt der normale, Schwelle auf den Warenwert
    expect(cartTotals([{ priceGross: 4800, quantity: 1, plan: monthly }], de)).toMatchObject({
      subtotal: 5300,
      shipping: 490,
      missingForFree: 200,
    });
    expect(cartTotals([{ priceGross: 1000, quantity: 1, plan: free }], withSpecial)).toMatchObject({
      shipping: 0,
      total: 1000,
    });
    // Einmalkauf dabei → normaler Versand, auch wenn der Plan gratis versendet
    expect(
      cartTotals(
        [
          { priceGross: 1000, quantity: 1, plan: free },
          { priceGross: 1000, quantity: 1 },
        ],
        withSpecial,
      ),
    ).toMatchObject({ shipping: 490, total: 2490 });
  });
});

describe("Prepaid (S7)", () => {
  const plan = { id: "p", shipping: "normal" as const, setupFee: 0, prepaid: { deliveries: 6 } };

  it("Versand je Lieferung des Blocks; die Gratis-Schwelle gilt fürs einzelne Paket", () => {
    // 6 × 30 € = 180 € im Korb, je Paket 30 € – unter der Schwelle von 50 €
    expect(cartTotals([{ priceGross: 18000, quantity: 1, plan }], de)).toMatchObject({
      subtotal: 18000,
      shipping: 6 * 490,
      prepaidShipping: 5 * 490,
      total: 18000 + 6 * 490,
      missingForFree: 2000,
    });
  });

  it("Versand gratis bzw. nur einmal", () => {
    expect(
      cartTotals([{ priceGross: 18000, quantity: 1, plan: { ...plan, shipping: "free" } }], de),
    ).toMatchObject({ shipping: 0, prepaidShipping: 0 });
    expect(
      cartTotals(
        [{ priceGross: 18000, quantity: 1, plan: { ...plan, shipping: "first_only" } }],
        de,
      ),
    ).toMatchObject({ shipping: 490, prepaidShipping: 0 });
  });

  it("Positionen ohne Versand (S8) zählen nicht für Versand und Gratis-Schwelle", () => {
    const club = { priceGross: 4900, quantity: 1, ships: false };
    // Nur ohne Versand: kostet nichts, auch ohne Zone
    expect(cartTotals([club], null)).toMatchObject({ shipping: 0, total: 4900 });
    expect(cartTotals([club], de)).toMatchObject({ shipping: 0, missingForFree: null });
    // Mit Ware: deren Versand; die Mitgliedschaft hebt sie nicht über die Schwelle
    expect(cartTotals([club, { priceGross: 1000, quantity: 1 }], de)).toMatchObject({
      shipping: 490,
      total: 6390,
      missingForFree: 4000,
    });
  });
});
