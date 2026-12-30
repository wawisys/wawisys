import { describe, expect, it } from "vitest";
import { clampPage, pageCount, pageHref, pageList, pageNumber, pageTitle } from "./paging";

describe("Blättern", () => {
  it("liest die Seite und fängt Unsinn ab", () => {
    expect(pageNumber("3")).toBe(3);
    for (const v of [undefined, "0", "-1", "abc", "1.5", "999999", ["2", "3"]])
      expect(pageNumber(v)).toBe(1);
  });

  it("zählt Seiten und bleibt im Bereich", () => {
    expect([0, 48, 49, 511].map((n) => pageCount(n))).toEqual([1, 1, 2, 11]);
    expect(clampPage(99, 511)).toBe(11);
    expect(clampPage(5, 0)).toBe(1);
  });

  it("behält Suche und Filter in der Adresse, Seite 1 ohne Angabe", () => {
    const params = { q: "Akku & Co", opt: ["Marke:Worx", "Marke:Bosch"], seite: "4", fremd: "x" };
    expect(pageHref("/suche", params, 2)).toBe(
      "/suche?q=Akku+%26+Co&opt=Marke%3AWorx&opt=Marke%3ABosch&seite=2",
    );
    expect(pageHref("/alle", {}, 1)).toBe("/alle");
    expect(pageTitle("Alle Artikel", 2)).toBe("Alle Artikel – Seite 2");
  });

  it("kürzt lange Seitenlisten", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(1, 11)).toEqual([1, 2, null, 11]);
    expect(pageList(4, 11)).toEqual([1, 2, 3, 4, 5, null, 11]);
    expect(pageList(6, 11)).toEqual([1, null, 5, 6, 7, null, 11]);
    expect(pageList(11, 11)).toEqual([1, null, 10, 11]);
  });
});
