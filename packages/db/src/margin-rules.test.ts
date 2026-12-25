import { describe, expect, it } from "vitest";
import {
  changePercent,
  lastDays,
  marginPercent,
  marginPeriodError,
  netFromGross,
  periodDays,
  previousPeriod,
  sumMargin,
} from "./margin-rules.js";

describe("Marge – Regeln", () => {
  it("rechnet netto aus brutto kaufmännisch gerundet", () => {
    expect(netFromGross(1000, 19)).toBe(840);
    expect(netFromGross(1000, 7)).toBe(935);
    expect(netFromGross(1000, 0)).toBe(1000);
  });

  it("zählt den Rohertrag nur über Positionen mit EK", () => {
    const t = sumMargin([
      { revenue: 1000, cost: 400 },
      { revenue: 500, cost: null },
      { revenue: 200, cost: 250 },
    ]);
    expect(t).toEqual({ revenue: 1700, costedRevenue: 1200, cost: 650, profit: 550, margin: 45.8 });
    expect(sumMargin([{ revenue: 300, cost: null }]).margin).toBeNull();
    expect(marginPercent(-100, 400)).toBe(-25);
  });

  it("vergleicht mit dem Zeitraum davor", () => {
    expect(changePercent(1500, 1000)).toBe(50);
    expect(changePercent(500, 1000)).toBe(-50);
    expect(changePercent(-200, -100)).toBe(-100);
    expect(changePercent(100, 0)).toBeNull();
  });

  it("Zeiträume: letzte Tage, gleich langer Zeitraum davor, Prüfung", () => {
    const p = lastDays("2026-03-01", 30);
    expect(p).toEqual({ from: "2026-01-31", to: "2026-03-01" });
    expect(periodDays(p)).toBe(30);
    expect(previousPeriod(p)).toEqual({ from: "2026-01-01", to: "2026-01-30" });
    expect(previousPeriod({ from: "2026-12-25", to: "2026-12-25" })).toEqual({
      from: "2026-12-24",
      to: "2026-12-24",
    });
    expect(marginPeriodError({ from: "2026-01-01", to: "2026-12-31" })).toBeNull();
    expect(marginPeriodError({ from: "2026-02-30", to: "2026-03-01" })).toMatch(/gültige/);
    expect(marginPeriodError({ from: "2026-03-01", to: "2026-02-01" })).toMatch(
      /vor seinem Beginn/,
    );
    expect(marginPeriodError({ from: "2020-01-01", to: "2026-01-01" })).toMatch(/zwei Jahre/);
  });
});
