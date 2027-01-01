import { describe, expect, it } from "vitest";
import { suggestGroupPriceMapping } from "./group-price-fields.js";
import { parseGroupPriceRows } from "./group-prices.js";

const headers = [
  "Artikelnummer",
  "Artikel",
  "Variante",
  "Normaler Preis netto",
  "Gruppenpreis netto",
  "Staffelpreise",
];
const row = (sku: string, price: string, tiers = "") => [sku, "Kaffee", "", "9,35", price, tiers];

describe("Preisliste einer Kundengruppe (C17)", () => {
  it("erkennt die Spalten der heruntergeladenen Liste, nicht den normalen Preis", () => {
    expect(suggestGroupPriceMapping(headers)).toEqual({ sku: 0, price: 4, tiers: 5 });
    expect(suggestGroupPriceMapping(["SKU", "Händlerpreis"])).toEqual({ sku: 0, price: 1 });
  });

  it("liest Preise und Staffeln, leer bleibt unverändert, „keiner“ entfernt", () => {
    const table = {
      headers,
      rows: [
        row("A", "8,50", "ab 10: 7,90; ab 50: 5 %"),
        row("B", ""),
        row("C", "keiner", "keine"),
        row("D", "", "10: 5 %"),
        row("'-E", "1,00"),
      ],
    };
    expect(parseGroupPriceRows(table, suggestGroupPriceMapping(headers))).toEqual({
      rows: [
        {
          line: 2,
          sku: "A",
          price: 850,
          tiers: [
            { minQuantity: 10, priceGross: 790 },
            { minQuantity: 50, percent: 5 },
          ],
        },
        { line: 4, sku: "C", price: null, tiers: [] },
        { line: 5, sku: "D", price: undefined, tiers: [{ minQuantity: 10, percent: 5 }] },
        { line: 6, sku: "-E", price: 100, tiers: undefined },
      ],
      problems: [],
    });
  });

  it("nennt fehlerhafte Zeilen und lässt sie aus", () => {
    const table = { headers, rows: [row("", "8,50"), row("A", "billig"), row("B", "1,00", "x")] };
    const { rows, problems } = parseGroupPriceRows(table, suggestGroupPriceMapping(headers));
    expect(rows).toEqual([]);
    expect(problems.map((p) => p.line)).toEqual([2, 3, 4]);
    expect(problems[1]!.message).toContain("billig");
  });
});
