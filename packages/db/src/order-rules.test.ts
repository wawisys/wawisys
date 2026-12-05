import { describe, expect, it } from "vitest";
import { includedTax, taxBreakdown, taxGroups } from "./order-rules.js";

describe("Steuer", () => {
  it("rechnet enthaltene Steuer", () => {
    expect(includedTax(11900, 19)).toBe(1900);
    expect(includedTax(10700, 7)).toBe(700);
    expect(includedTax(4990, 19)).toBe(797);
    expect(includedTax(4990, 0)).toBe(0);
  });

  it("verteilt den Versand anteilig auf die Sätze", () => {
    expect(taxBreakdown([{ lineTotal: 11900, taxRate: 19 }], 490)).toEqual({
      "19": includedTax(12390, 19),
    });
    const mixed = taxBreakdown(
      [
        { lineTotal: 10000, taxRate: 19 },
        { lineTotal: 10000, taxRate: 7 },
      ],
      1000,
    );
    expect(mixed).toEqual({ "19": includedTax(10500, 19), "7": includedTax(10500, 7) });
    expect(taxBreakdown([{ lineTotal: 5000, taxRate: 0 }], 490)).toEqual({});
  });

  it("liefert brutto, Steuer und netto je Satz – Summe gleich Gesamtbetrag", () => {
    const groups = taxGroups(
      [
        { lineTotal: 10000, taxRate: 19 },
        { lineTotal: 3333, taxRate: 7 },
      ],
      490,
    );
    expect(groups.reduce((a, g) => a + g.gross, 0)).toBe(13823);
    for (const g of groups) expect(g.net + g.tax).toBe(g.gross);
    expect(groups.map((g) => g.rate)).toEqual([19, 7]);
  });
});
