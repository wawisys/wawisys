import { describe, expect, it } from "vitest";
import { splitPartNumbers } from "./catalog-rules.js";
import {
  cleanSearch,
  correctSearch,
  escapeLike,
  joinedTerms,
  normalizeCode,
  normalizeSearch,
  searchTerms,
  typoDistance,
} from "./storefront-search.js";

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

  it("Herstellernummern: Trennzeichen zählen nicht, aufgeteilte werden zusammengesetzt", () => {
    for (const n of ["577 86 46-03", "577.86.46/03", "577864603"])
      expect(normalizeCode(n)).toBe("577864603");
    expect(joinedTerms(["Akku", "577", "86", "46-03"])).toEqual(["Akku", "577 86 46-03"]);
    expect(joinedTerms(["Automower", "310"])).toBeNull();
    expect(joinedTerms(["S7", "MaxV"])).toBeNull();
    expect(splitPartNumbers("577 86 46-03\n 588 14 64-01; 577 86 46-03,,")).toEqual([
      "577 86 46-03",
      "588 14 64-01",
    ]);
  });

  it("berichtigt Tippfehler, aber nie Nummern", () => {
    const words = ["Akku", "passend", "Gardena", "Mähroboter-Messer", "S7"];
    expect(typoDistance("gardena", "gardnea", 2)).toBe(1);
    expect(correctSearch("Aku Gardna", words)).toBe("Akku Gardena");
    expect(correctSearch("Akkku Gardnea", words)).toBe("Akku Gardena");
    expect(correctSearch("Akku S8", words)).toBeNull();
    expect(correctSearch("5778646-04", ["5778646-03"])).toBeNull();
    expect(correctSearch("Kaffeemaschine", words)).toBeNull();
  });

  it("nimmt Platzhalter wörtlich", () => {
    expect(escapeLike("50%_\\")).toBe("50\\%\\_\\\\");
  });
});
