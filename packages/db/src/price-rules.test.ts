import { describe, expect, it } from "vitest";
import {
  ceilX9,
  DEFAULT_PRICE_RULE,
  floorX9,
  marginPercent,
  minMarginPrice,
  priceRuleProblem,
  priceSuggestion,
  type PriceInput,
} from "./price-rules.js";

/* KI Automat Sprint 8: Preisvorschläge nach Reichweite, ,x9, Mindestmarge, höchstens 10 % */
const base: PriceInput = {
  priceGross: 499,
  taxRate: 7,
  purchasePrice: 200,
  onHand: 50,
  sold: 9,
  windowDays: 90,
  daysSinceSale: 3,
  ageDays: 200,
  leadTimeDays: 7,
  daysSinceChange: null,
  hasOffer: false,
  rule: DEFAULT_PRICE_RULE,
};
/** Ohne geschütztes Leerzeichen vor „€“ */
const suggest = (input: Partial<PriceInput>) => {
  const v = priceSuggestion({ ...base, ...input });
  if (v.kind !== "suggest") throw new Error(`kein Vorschlag: ${v.reason}`);
  return { ...v, steps: v.steps.map((step) => step.replace(/\u00a0/g, " ")) };
};

describe("Rundung und Marge", () => {
  it("rundet auf ,x9", () => {
    expect(floorX9(474)).toBe(469);
    expect(floorX9(469)).toBe(469);
    expect(ceilX9(524)).toBe(529);
    expect(ceilX9(469)).toBe(469);
  });

  it("Marge vom Nettopreis und kleinster Preis für die Mindestmarge", () => {
    expect(Math.round(marginPercent(499, 7, 200)!)).toBe(57);
    // 200 / 0,7 × 1,07 = 305,7 → 306
    expect(minMarginPrice(200, 7, 30)).toBe(306);
    expect(Math.round(marginPercent(306, 7, 200)!)).toBe(30);
  });

  it("prüft die Regel", () => {
    expect(priceRuleProblem(DEFAULT_PRICE_RULE)).toBeNull();
    expect(priceRuleProblem({ ...DEFAULT_PRICE_RULE, stepPercent: 12 })).toBe(
      "Änderung je Schritt (%): ganze Zahl von 1 bis 10.",
    );
  });
});

describe("Preisvorschlag", () => {
  it("senkt, wenn der Bestand länger als 90 Tage reicht", () => {
    // 0,1 am Tag, 50 Stück → 500 Tage; 4,99 × 0,95 = 4,74 → 4,69
    const v = suggest({});
    expect(v).toMatchObject({ direction: "lower", newPrice: 469, coverageDays: 500 });
    expect(v.steps).toEqual([
      "Preis 4,99 € brutto (7 % MwSt.) = 4,66 € netto, EK 2,00 € → Marge 57 %",
      "Abverkauf: 9 in 90 Tagen = 0,1 pro Tag; Bestand 50 reicht 500 Tage",
      "Reicht länger als 90 Tage → senken um 5 %: 4,74 € → gerundet 4,69 €",
      "Neuer Preis 4,69 € (−6 %), Marge 54 %",
    ]);
  });

  it("senkt nach 60 Tagen ohne Verkauf", () => {
    const v = suggest({ sold: 0, daysSinceSale: null, onHand: 5 });
    expect(v).toMatchObject({ direction: "lower", newPrice: 469, why: "60 Tage ohne Verkauf" });
    expect(priceSuggestion({ ...base, sold: 0, daysSinceSale: null, onHand: 0 }).kind).toBe("skip");
  });

  it("erhöht, wenn knapp und gefragt", () => {
    // 1 am Tag, 10 Stück → 10 Tage < 7 + 14; 4,99 × 1,05 = 5,24 → 5,29
    const v = suggest({ sold: 90, onHand: 10 });
    expect(v).toMatchObject({ direction: "raise", newPrice: 529 });
    // Zu wenige Verkäufe: nicht erhöhen
    expect(priceSuggestion({ ...base, sold: 9, onHand: 0 }).kind).toBe("skip");
  });

  it("nie unter die Mindestmarge", () => {
    // EK 3,10: mindestens 4,74 → 4,79 statt 4,69
    const v = suggest({ purchasePrice: 310 });
    expect(v.newPrice).toBe(479);
    expect(v.steps).toContain("Mindestmarge 30 %: nicht unter 4,74 € → 4,79 €");
    expect(Math.round(v.marginNew!)).toBeGreaterThanOrEqual(30);
    // EK 3,20: Mindestmarge erst bei 4,99 – kein Vorschlag
    expect(priceSuggestion({ ...base, purchasePrice: 320 })).toEqual({
      kind: "skip",
      reason: "none",
    });
  });

  it("unter der Mindestmarge: erhöhen, höchstens 10 %", () => {
    // EK 4,00: mindestens 6,12 – höchstens +10 % → 5,39
    const v = suggest({ purchasePrice: 400 });
    expect(v).toMatchObject({ direction: "raise", newPrice: 539 });
    expect(v.steps).toContain("Höchstens 10 % je Schritt → 5,39 €, noch unter der Mindestmarge");
  });

  it("kleine Preise: lieber weniger als über 10 %", () => {
    // 1,00 × 0,95 = 0,95 → 0,89 wäre −11 % → 0,99
    expect(suggest({ priceGross: 100, purchasePrice: 20 }).newPrice).toBe(99);
  });

  it("lässt aus: ohne EK, MHD-Angebot, kürzlich geändert, wenig Daten", () => {
    expect(priceSuggestion({ ...base, purchasePrice: null })).toEqual({
      kind: "skip",
      reason: "no_cost",
    });
    expect(priceSuggestion({ ...base, hasOffer: true })).toEqual({
      kind: "skip",
      reason: "offer",
    });
    expect(priceSuggestion({ ...base, daysSinceChange: 5 })).toEqual({
      kind: "skip",
      reason: "gap",
    });
    expect(suggest({ daysSinceChange: 14 }).newPrice).toBe(469);
    expect(priceSuggestion({ ...base, ageDays: 10 }).kind).toBe("skip");
  });
});
