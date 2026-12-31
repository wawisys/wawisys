import { describe, expect, it } from "vitest";
import { barcodeCandidate, partNumberCandidates } from "./part-number-candidates";

/* Texte, wie die Texterkennung sie von echten Typenschildern liest (mit typischen Fehlern) */

describe("partNumberCandidates", () => {
  it("Husqvarna: PNC vor Seriennummer, Trennzeichen bleiben zusammen", () => {
    const text = [
      "HUSQVARNA",
      "Type: LC 140S",
      "PNC 967 62 34-01",
      "S/N 20181500123",
      "230V 50Hz 1600W",
      "Made in China 2018",
    ].join("\n");
    const result = partNumberCandidates(text);
    expect(result[0]).toBe("967 62 34 01");
    expect(result).toContain("LC 140S");
    expect(result.at(-1)).toBe("20181500123");
    expect(result).not.toContain("230V");
    expect(result).not.toContain("2018");
  });

  it("Gardena: Art.-Nr. mit Beschriftung in der Zeile darüber", () => {
    const text = ["GARDENA", "Art.-Nr.", "967O3-20", "Made in Germany"].join("\n");
    expect(partNumberCandidates(text)[0]).toBe("96703 20");
  });

  it("Worx: Modell mit Buchstaben, verlesene Ziffern nur in Ziffernblöcken", () => {
    const text = "WORX Model: WG779E.2\nSerial No. WX12345678\nIP X4";
    const result = partNumberCandidates(text);
    expect(result[0]).toBe("WG779E 2");
    expect(result.indexOf("WX12345678")).toBeGreaterThan(0);
  });

  it("korrigiert O/I/S/B in Ziffernblöcken, doppelte Nummern einmal, höchstens sechs", () => {
    expect(partNumberCandidates("P/N 5O1 2I5")[0]).toBe("501 215");
    expect(partNumberCandidates("Art.-Nr. 1234-56\nArt.Nr. 123456")).toEqual(["1234 56"]);
    const many = Array.from({ length: 10 }, (_, i) => `10${i}000${i}`).join("\n");
    expect(partNumberCandidates(many)).toHaveLength(6);
  });

  it("ohne Nummer nichts", () => {
    expect(partNumberCandidates("MADE IN GERMANY\nCE")).toEqual([]);
    expect(partNumberCandidates("")).toEqual([]);
  });
});

describe("barcodeCandidate", () => {
  it("nimmt Nummern, keine Adressen", () => {
    expect(barcodeCandidate("4078500021981")).toBe("4078500021981");
    expect(barcodeCandidate("https://example.com/x")).toBeNull();
    expect(barcodeCandidate("abc")).toBeNull();
  });
});
