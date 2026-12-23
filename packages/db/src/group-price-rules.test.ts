import { describe, expect, it } from "vitest";
import {
  discounted,
  grossPrice,
  groupProblem,
  groupUnitPrice,
  netPrice,
  oneTimePrice,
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
