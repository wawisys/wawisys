import { describe, expect, it } from "vitest";
import {
  discounted,
  grossPrice,
  groupProblem,
  groupUnitPrice,
  netPrice,
  nextTier,
  oneTimePrice,
  tierNotes,
  tierPercent,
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
    expect(tierPercent(tiers, 4)).toBe(0);
    expect(tierPercent(tiers, 5)).toBe(5);
    expect(tierPercent(tiers, 99)).toBe(10);
    expect(nextTier(tiers, 4)).toEqual({ minQuantity: 5, percent: 5, missing: 1 });
    expect(nextTier(tiers, 7)).toEqual({ minQuantity: 10, percent: 10, missing: 3 });
    expect(nextTier(tiers, 10)).toBeNull();
    // Höhere Menge mit weniger Rabatt ist keine „nächste Stufe“
    expect(nextTier([...tiers, { minQuantity: 20, percent: 3 }], 12)).toBeNull();
  });

  it("Gruppe mit eigenen Stufen ersetzt die für alle", () => {
    const all = [
      { groupId: null, minQuantity: 2, percent: 20 },
      { groupId: "g", minQuantity: 10, percent: 15 },
    ];
    expect(tiersFor(all, "g")).toEqual([{ minQuantity: 10, percent: 15 }]);
    expect(tiersFor(all, "andere")).toEqual([{ minQuantity: 2, percent: 20 }]);
    expect(tiersFor(all, null)).toEqual([{ minQuantity: 2, percent: 20 }]);
  });

  it("bester Preis gewinnt, Rabatte stapeln sich nicht", () => {
    expect(oneTimePrice(1000, "x", null, null, 5)).toBe(950);
    expect(oneTimePrice(1000, "x", 10, null, 5)).toBe(900);
    expect(oneTimePrice(1000, "fest", null, group, 50)).toBe(500);
    expect(oneTimePrice(1000, "x", null, group, 15)).toBe(850);
  });

  it("Eingaben und Hinweise", () => {
    expect(tierProblem({ minQuantity: 2, percent: 1 })).toBeNull();
    expect(tierProblem({ minQuantity: 1, percent: 5 })).toMatch(/Menge/);
    expect(tierProblem({ minQuantity: 2.5, percent: 5 })).toMatch(/Menge/);
    expect(tierProblem({ minQuantity: 5, percent: 95 })).toMatch(/Rabatt/);
    expect(tierNotes(null)).toEqual({ applied: null, next: null });
    expect(tierNotes({ percent: 5, next: { minQuantity: 10, percent: 10, missing: 3 } })).toEqual({
      applied: "Staffelpreis: 5 % günstiger",
      next: "Noch 3 Stück, dann 10 % günstiger (ab 10 Stück)",
    });
  });
});
