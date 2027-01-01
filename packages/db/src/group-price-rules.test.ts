import { describe, expect, it } from "vitest";
import {
  discounted,
  grossPrice,
  groupProblem,
  groupUnitPrice,
  netPrice,
  fixedTierProblem,
  nextTier,
  oneTimePrice,
  formatTiers,
  parseTiers,
  tierNotes,
  tierPrice,
  tierProblem,
  tiersFor,
} from "./group-price-rules.js";

/* B2B-Preise (Sprint C12): Rabatt, fester Preis, Mitgliederpreis, netto/brutto. */
const group = { percent: 10, prices: { fest: 500 } };

describe("Gruppenpreise", () => {
  it("Rabatt in Prozent, gerundet auf Cent", () => {
    expect(discounted(1999, 10)).toBe(1799);
    expect(discounted(1000, 0)).toBe(1000);
    expect(discounted(5, 90)).toBe(0);
  });

  it("fester Preis vor dem Rabatt", () => {
    expect(groupUnitPrice(900, "fest", group)).toBe(500);
    expect(groupUnitPrice(900, "andere", group)).toBe(810);
  });

  it("nie teurer als der Listenpreis, bester Preis mit Mitgliederrabatt", () => {
    expect(oneTimePrice(400, "fest", null, group)).toBe(400);
    expect(oneTimePrice(1000, "x", null, null)).toBe(1000);
    expect(oneTimePrice(1000, "x", 20, group)).toBe(800);
    expect(oneTimePrice(1000, "x", 5, group)).toBe(900);
    expect(oneTimePrice(900, "fest", 20, group)).toBe(500);
  });

  it("netto und brutto passen zusammen", () => {
    expect(netPrice(1190, 19)).toBe(1000);
    expect(netPrice(107, 7)).toBe(100);
    expect(grossPrice(1000, 19)).toBe(1190);
    expect(netPrice(grossPrice(1234, 19), 19)).toBe(1234);
    expect(netPrice(500, 0)).toBe(500);
  });

  it("prüft Name und Rabatt mit deutschen Meldungen", () => {
    expect(groupProblem({ name: "Händler", percent: 15 })).toBeNull();
    expect(groupProblem({ name: "  ", percent: 0 })).toMatch(/Namen/);
    expect(groupProblem({ name: "x".repeat(61), percent: 0 })).toMatch(/60 Zeichen/);
    expect(groupProblem({ name: "Gastro", percent: 91 })).toMatch(/zwischen 0 und 90/);
    expect(groupProblem({ name: "Gastro", percent: 2.5 })).toMatch(/zwischen/);
  });
});

describe("Staffelpreise", () => {
  const tiers = [
    { minQuantity: 10, percent: 10 },
    { minQuantity: 5, percent: 5 },
  ];

  it("beste erreichte Stufe und die nächste", () => {
    expect(tierPrice(tiers, 4, 1000, "x")).toBeNull();
    expect(tierPrice(tiers, 5, 1000, "x")).toEqual({ price: 950, percent: 5 });
    expect(tierPrice(tiers, 99, 1000, "x")).toEqual({ price: 900, percent: 10 });
    expect(nextTier(tiers, 4, 1000, "x", 1000)).toEqual({
      minQuantity: 5,
      percent: 5,
      price: 950,
      missing: 1,
    });
    expect(nextTier(tiers, 7, 1000, "x", 950)).toMatchObject({ minQuantity: 10, missing: 3 });
    expect(nextTier(tiers, 10, 1000, "x", 900)).toBeNull();
    // Höhere Menge mit weniger Rabatt ist keine „nächste Stufe“
    expect(nextTier([...tiers, { minQuantity: 20, percent: 3 }], 12, 1000, "x", 900)).toBeNull();
  });

  it("feste Preise je Variante neben Prozent; der niedrigere gilt", () => {
    const mixed = [
      { minQuantity: 5, percent: 0, prices: { a: 800 } },
      { minQuantity: 10, percent: 10, prices: { a: 950 } },
    ];
    expect(tierPrice(mixed, 5, 1000, "a")).toEqual({ price: 800, percent: null });
    expect(tierPrice(mixed, 5, 1000, "b")).toBeNull();
    // Ab 10 wäre für a alles teurer als die Stufe ab 5 – es bleibt beim besten Preis
    expect(tierPrice(mixed, 10, 1000, "a")).toEqual({ price: 800, percent: null });
    expect(tierPrice(mixed, 10, 1000, "b")).toEqual({ price: 900, percent: 10 });
    expect(nextTier(mixed, 1, 1000, "b", 1000)).toMatchObject({ minQuantity: 10, price: 900 });
    // Gruppe zahlt schon 850: erst die 800 sind günstiger
    expect(nextTier(mixed, 1, 1000, "a", 850)).toMatchObject({ minQuantity: 5, percent: null });
    expect(nextTier(mixed, 1, 1000, "a", 700)).toBeNull();
  });

  it("Gruppe mit eigenen Stufen ersetzt die für alle", () => {
    const all = [
      { groupId: null, minQuantity: 2, percent: 20 },
      { groupId: "g", minQuantity: 10, percent: 15 },
    ];
    expect(tiersFor(all, "g")).toEqual([{ minQuantity: 10, percent: 15 }]);
    expect(tiersFor(all, "andere")).toEqual([{ minQuantity: 2, percent: 20 }]);
    expect(tiersFor(all, null)).toEqual([{ minQuantity: 2, percent: 20 }]);
    // Feste Preise zählen als eigene Stufen und landen in derselben Stufe wie Prozente
    const fixed = [
      ...all,
      { groupId: "g", minQuantity: 10, variantId: "a", priceGross: 700 },
      { groupId: "h", minQuantity: 5, variantId: "a", priceGross: 600 },
    ];
    expect(tiersFor(fixed, "g")).toEqual([{ minQuantity: 10, percent: 15, prices: { a: 700 } }]);
    expect(tiersFor(fixed, "h")).toEqual([{ minQuantity: 5, percent: 0, prices: { a: 600 } }]);
  });

  it("bester Preis gewinnt, Rabatte stapeln sich nicht", () => {
    expect(oneTimePrice(1000, "x", null, null, 950)).toBe(950);
    expect(oneTimePrice(1000, "x", 10, null, 950)).toBe(900);
    expect(oneTimePrice(1000, "fest", null, group, 700)).toBe(500);
    expect(oneTimePrice(1000, "x", null, group, 850)).toBe(850);
  });

  it("Eingaben und Hinweise", () => {
    expect(tierProblem({ minQuantity: 2, percent: 1 })).toBeNull();
    expect(tierProblem({ minQuantity: 1, percent: 5 })).toMatch(/Menge/);
    expect(tierProblem({ minQuantity: 2.5, percent: 5 })).toMatch(/Menge/);
    expect(tierProblem({ minQuantity: 5, percent: 95 })).toMatch(/Rabatt/);
    expect(tierNotes(null)).toEqual({ applied: null, next: null });
    const percent = {
      applied: { price: 950, percent: 5 },
      next: { minQuantity: 10, percent: 10, price: 900, missing: 3 },
    };
    expect(tierNotes(percent)).toEqual({
      applied: "Staffelpreis: 5 % günstiger",
      next: "Noch 3 Stück, dann 10 % günstiger (ab 10 Stück)",
    });
    const fixed = {
      applied: { price: 850, percent: null },
      next: { minQuantity: 50, percent: null, price: 790, missing: 1 },
    };
    expect(tierNotes(fixed, (p) => `${p} ct`)).toEqual({
      applied: "Staffelpreis: 850 ct je Stück",
      next: "Noch 1 Stück, dann 790 ct je Stück (ab 50 Stück)",
    });
    expect(fixedTierProblem({ minQuantity: 5, priceGross: 999 }, 1000)).toBeNull();
    expect(fixedTierProblem({ minQuantity: 5, priceGross: 1000 }, 1000)).toMatch(/unter dem/);
    expect(fixedTierProblem({ minQuantity: 5, priceGross: 0 }, 1000)).toMatch(/gültigen Preis/);
  });

  it("liest Staffeln aus einer Tabellenzelle", () => {
    expect(parseTiers("")).toBeNull();
    expect(parseTiers("keine")).toEqual([]);
    expect(parseTiers("50: 7,90; ab 10 Stück = 8,50 €")).toEqual([
      { minQuantity: 10, priceGross: 850 },
      { minQuantity: 50, priceGross: 790 },
    ]);
    expect(parseTiers("10:5%|50:10 %")).toEqual([
      { minQuantity: 10, percent: 5 },
      { minQuantity: 50, percent: 10 },
    ]);
    for (const [text, message] of [
      ["8,50", /bitte wie/],
      ["10: billig", /bitte wie/],
      ["1: 8,50", /Menge/],
      ["10: 95 %", /Rabatt/],
      ["10: 8,50; 10: 8,00", /doppelt/],
    ] as const)
      expect(parseTiers(text)).toMatch(message);
  });

  it("Prozent und fester Preis ab derselben Menge; Ausgabe lässt sich wieder einlesen", () => {
    const tiers = parseTiers("50: 7,90; 10: 8,50; 10: 5 %");
    expect(tiers).toHaveLength(3);
    const text = formatTiers(tiers as Exclude<typeof tiers, string | null>);
    expect(text).toBe("ab 10: 8,50; ab 10: 5 %; ab 50: 7,90");
    expect(parseTiers(text)).toEqual(tiers);
    expect(formatTiers([])).toBe("");
  });
});
