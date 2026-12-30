import { describe, expect, it } from "vitest";
import { cleanCode, codeMatches, pickLine } from "./scan-codes";

describe("cleanCode", () => {
  it("entfernt Steuerzeichen und Leerraum, kürzt auf 64 Zeichen", () => {
    expect(cleanCode(" 4006381333931\r\n")).toBe("4006381333931");
    expect(cleanCode("\u001dABC-1")).toBe("ABC-1");
    expect(cleanCode("x".repeat(80))).toHaveLength(64);
    expect(cleanCode("   ")).toBe("");
  });
});

describe("codeMatches", () => {
  const item = { sku: "AKKU-315", ean: "0012345678905" };
  it("vergleicht SKU ohne Groß/Klein", () => {
    expect(codeMatches("akku-315", item)).toBe(true);
    expect(codeMatches("AKKU-31", item)).toBe(false);
  });
  it("vergleicht EAN mit und ohne führende Nullen", () => {
    expect(codeMatches("0012345678905", item)).toBe(true);
    expect(codeMatches("012345678905", item)).toBe(true); // UPC-A
    expect(codeMatches("12345678905", item)).toBe(true);
    expect(codeMatches("12345678906", item)).toBe(false);
  });
  it("ohne EAN zählt nur die SKU", () => {
    expect(codeMatches("123456", { sku: "X", ean: null })).toBe(false);
    expect(codeMatches("", { sku: "", ean: null })).toBe(false);
  });
});

describe("pickLine", () => {
  const lines = [
    { id: "a", sku: "S1", ean: "4006381333931", full: true },
    { id: "b", sku: "S1b", ean: "4006381333931", full: false },
    { id: "c", sku: "S2", ean: null, full: false },
  ];
  it("nimmt die passende Zeile, die noch nicht voll ist", () => {
    expect(pickLine("4006381333931", lines, (l) => l.full)?.id).toBe("b");
    expect(pickLine("s2", lines)?.id).toBe("c");
    expect(pickLine("nix", lines)).toBeNull();
  });
  it("sind alle voll, bleibt es bei der ersten", () => {
    expect(pickLine("4006381333931", lines, () => true)?.id).toBe("a");
  });
});
