import { describe, expect, it } from "vitest";
import {
  DEFAULT_OFFER_END_DAYS,
  DEFAULT_OFFER_STEPS,
  daysLeft,
  lastSaleDay,
  normalizeSteps,
  offerLabel,
  offerPrice,
  offerReason,
  stepPercent,
} from "./offer-rules.js";

describe("Angebot je Charge (KI Automat Sprint 2)", () => {
  it("Stufen nach Restlaufzeit wie mit Len besprochen (MHD 12.02.)", () => {
    const mhd = "2027-02-12";
    const at = (day: string) => stepPercent(DEFAULT_OFFER_STEPS, daysLeft(mhd, day));
    expect(at("2027-01-07")).toBe(20);
    expect(at("2027-01-12")).toBe(20); // 31 Tage
    expect(at("2027-01-13")).toBe(30); // 30 Tage
    expect(at("2027-01-18")).toBe(30);
    expect(at("2027-01-19")).toBe(50); // 24 Tage
    expect(lastSaleDay(mhd, DEFAULT_OFFER_END_DAYS)).toBe("2027-01-26");
  });

  it("rundet auf volle Cent ab, auch bei 7 und 19 % USt gleich", () => {
    expect(offerPrice(499, 20)).toBe(399);
    expect(offerPrice(349, 30)).toBe(244); // 244,3
    expect(offerPrice(349, 50)).toBe(174); // 174,5
    expect(offerPrice(1, 50)).toBe(0);
  });

  it("nennt Grund und MHD", () => {
    expect(offerReason(20, "2027-02-12")).toBe(
      "20 % günstiger, weil das MHD am 12.02.2027 abläuft",
    );
    expect(offerLabel("2027-02-12")).toBe("Angebot, MHD 12.02.2027");
  });

  it("prüft die Stufen", () => {
    expect(normalizeSteps(DEFAULT_OFFER_STEPS, 17)).toEqual(DEFAULT_OFFER_STEPS);
    expect(normalizeSteps([...DEFAULT_OFFER_STEPS].reverse(), 17)).toEqual(DEFAULT_OFFER_STEPS);
    expect(normalizeSteps([], 17)).toMatch(/1 bis 5/);
    expect(normalizeSteps([{ percent: 20, daysLeft: 40 }], 17)).toMatch(/von Anfang an/);
    expect(
      normalizeSteps(
        [
          { percent: 30, daysLeft: null },
          { percent: 20, daysLeft: 30 },
        ],
        17,
      ),
    ).toMatch(/höher der Rabatt/);
    expect(
      normalizeSteps(
        [
          { percent: 20, daysLeft: null },
          { percent: 30, daysLeft: 10 },
        ],
        17,
      ),
    ).toMatch(/Angebotsende/);
    expect(normalizeSteps([{ percent: 95, daysLeft: null }], 17)).toMatch(/1 bis 90/);
  });
});
