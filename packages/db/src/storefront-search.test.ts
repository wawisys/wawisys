import { describe, expect, it } from "vitest";
import { cleanSearch, escapeLike, normalizeSearch, searchTerms } from "./storefront-search.js";

describe("Suche im Shop", () => {
  it("räumt die Eingabe auf", () => {
    expect(cleanSearch("  Akku \n Gardena ")).toBe("Akku Gardena");
    expect(cleanSearch("x".repeat(300))).toHaveLength(100);
    expect(cleanSearch(["a", "b"])).toBe("");
    expect(cleanSearch(undefined)).toBe("");
  });

  it("macht Schreibweisen gleich", () => {
    expect(normalizeSearch("Räder")).toBe(normalizeSearch("raeder"));
    expect(normalizeSearch("S7 MaxV")).toBe(normalizeSearch("s7-maxv"));
  });

  it("zerlegt in höchstens acht Wörter ohne leere", () => {
    expect(searchTerms("Messer - Gardena")).toEqual(["Messer", "Gardena"]);
    expect(searchTerms("a b c d e f g h i j")).toHaveLength(8);
    expect(searchTerms("  ")).toEqual([]);
  });

  it("nimmt Platzhalter wörtlich", () => {
    expect(escapeLike("50%_\\")).toBe("50\\%\\_\\\\");
  });
});
