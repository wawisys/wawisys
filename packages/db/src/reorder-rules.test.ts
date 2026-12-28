import { describe, expect, it } from "vitest";
import {
  averageShelfLife,
  coverageLabel,
  lowSalesData,
  perWeek,
  reorderPlan,
  reorderSteps,
  salesWindowDays,
  seasonFactor,
  seasonLabel,
} from "./reorder-rules.js";

/* Bestellvorschlag aus Abverkauf und Abo-Prognose (Sprint K3) */
const base = {
  onHand: 3,
  onOrder: 0,
  minStock: null,
  targetStock: null,
  minQuantity: 1,
  sold: 45,
  windowDays: 90,
  leadTimeDays: 14,
  coverageDays: 28,
  subscriptionLead: 0,
  subscriptionTotal: 0,
};

describe("Bestellvorschlag", () => {
  it("Abverkauf: bestellen, wenn es bis zum Eintreffen nicht reicht", () => {
    // 0,5 am Tag: 7 bis zum Eintreffen, 21 bis zum Ende der Reichweite
    expect(reorderPlan(base)).toMatchObject({ quantity: 18, leadDemand: 7, demand: 21 });
    expect(reorderPlan({ ...base, onHand: 8 }).quantity).toBe(0);
    expect(reorderPlan({ ...base, onHand: 7 }).quantity).toBe(14);
    expect(reorderPlan({ ...base, onOrder: 5 }).quantity).toBe(0);
  });

  it("Abo-Bedarf und Mindestbestand als Puffer", () => {
    expect(reorderPlan({ ...base, subscriptionLead: 2, subscriptionTotal: 6 })).toMatchObject({
      quantity: 24,
      leadDemand: 9,
      demand: 27,
    });
    // Puffer 5: Bestellpunkt 12, Ziel 26
    expect(reorderPlan({ ...base, onHand: 10, minStock: 5 }).quantity).toBe(16);
  });

  it("„Auffüllen bis“: der größere Wert gewinnt; Mindestmenge", () => {
    expect(reorderPlan({ ...base, targetStock: 50 }).quantity).toBe(47);
    expect(reorderPlan({ ...base, targetStock: 10 }).quantity).toBe(18);
    expect(reorderPlan({ ...base, minQuantity: 24 }).quantity).toBe(24);
  });

  it("ohne Verkäufe gilt die Regel aus K1", () => {
    const k1 = { ...base, sold: 0, minStock: 5 };
    expect(reorderPlan(k1).quantity).toBe(7); // 2 × 5 − 3
    expect(reorderPlan({ ...k1, targetStock: 20 }).quantity).toBe(17);
    expect(reorderPlan({ ...k1, onHand: 6 }).quantity).toBe(0);
    expect(reorderPlan({ ...base, sold: 0 }).quantity).toBe(0);
    // Ohne Lieferzeit: Bedarf nur aus der Reichweite
    expect(reorderPlan({ ...base, onHand: 0, leadTimeDays: null })).toMatchObject({
      quantity: 14,
      leadDemand: 0,
    });
  });

  it("Zeitraum, Anzeige", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    expect(salesWindowDays(null, now)).toBe(90);
    expect(salesWindowDays(new Date("2026-12-25T12:00:00Z"), now)).toBe(14);
    expect(salesWindowDays(new Date("2026-11-26T12:00:00Z"), now)).toBe(30);
    expect(salesWindowDays(new Date("2025-01-01T00:00:00Z"), now)).toBe(90);
    expect(perWeek(36, 90)).toBe("2,8 pro Woche");
    expect(coverageLabel(28)).toBe("4 Wochen");
    expect(coverageLabel(10)).toBe("10 Tage");
  });

  it("Saison aus dem Vorjahr (K7)", () => {
    // Vorjahr: 30 in 90 Tagen, danach 42 in 42 Tagen → doppelt so viel am Tag → ×3 begrenzt
    expect(seasonFactor({ base: 30, baseDays: 90, upcoming: 42, upcomingDays: 42 })).toBe(3);
    expect(seasonFactor({ base: 45, baseDays: 90, upcoming: 42, upcomingDays: 42 })).toBe(2);
    expect(seasonFactor({ base: 90, baseDays: 90, upcoming: 34, upcomingDays: 42 })).toBe(0.8);
    expect(seasonFactor({ base: 90, baseDays: 90, upcoming: 0, upcomingDays: 42 })).toBe(0.5);
    // Zu wenig Verkäufe im Vergleichszeitraum → kein Faktor
    expect(seasonFactor({ base: 9, baseDays: 90, upcoming: 40, upcomingDays: 42 })).toBeNull();
    expect(seasonLabel(2)).toBe("×2,0");
    expect(seasonLabel(1.8)).toBe("×1,8");
    // 0,5 am Tag × 2 → Bedarf 42 in 42 Tagen, bis zum Eintreffen 14
    expect(reorderPlan({ ...base, seasonFactor: 2 })).toMatchObject({
      quantity: 39,
      leadDemand: 14,
      demand: 42,
    });
    expect(reorderPlan({ ...base, seasonFactor: null })).toMatchObject(reorderPlan(base));
  });
});

/* KI Automat Sprint 7: Beispiel aus dem Konzept, MHD-Obergrenze, wenig Daten, Rechnung */
describe("Nachbestellung mit MHD", () => {
  // 4 am Tag (112 in 28 Tagen), 7 Tage Lieferzeit, 12 Reserve → Meldebestand 40
  const mhd = {
    ...base,
    onHand: 40,
    minStock: 12,
    sold: 112,
    windowDays: 28,
    leadTimeDays: 7,
  };

  it("bestellt ab 40 Stück", () => {
    expect(reorderPlan({ ...mhd, onHand: 41 }).quantity).toBe(0);
    const plan = reorderPlan(mhd);
    expect(plan).toMatchObject({ reorderPoint: 40, rate: 4, available: 40, target: 152 });
    expect(plan.quantity).toBe(112);
    expect(reorderSteps(mhd, plan).slice(0, 2)).toEqual([
      "Abverkauf: 112 in 28 Tagen = 4 pro Tag",
      "Meldebestand: 4 × 7 Tage Lieferzeit = 28, + 12 Mindestbestand = 40",
    ]);
  });

  it("höchstens, was vor dem MHD verkauft wird – nach dem Rest beim Eintreffen", () => {
    // 21 Tage haltbar: 4 × 21 = 84, beim Eintreffen sind noch 40 − 28 = 12 da → 72
    const plan = reorderPlan({ ...mhd, shelfLifeDays: 21 });
    expect(plan).toMatchObject({ cap: 72, quantity: 72, overCap: false });
    // Abos bis zum MHD zählen mit
    expect(reorderPlan({ ...mhd, shelfLifeDays: 21, subscriptionShelf: 6 }).cap).toBe(78);
    // Mindestmenge über der Grenze: bleibt, aber gekennzeichnet
    expect(reorderPlan({ ...mhd, shelfLifeDays: 21, minQuantity: 96 })).toMatchObject({
      quantity: 96,
      overCap: true,
    });
    // Reicht der Rest bis zum MHD, kein Vorschlag
    expect(reorderPlan({ ...mhd, shelfLifeDays: 3 }).quantity).toBe(0);
  });

  it("unter 28 Tagen Daten zählt nur der Mindestbestand", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    expect(lowSalesData(new Date("2026-12-10T12:00:00Z"), now)).toBe(true);
    expect(lowSalesData(new Date("2026-11-30T12:00:00Z"), now)).toBe(false);
    expect(lowSalesData(null, now)).toBe(false);
    const plan = reorderPlan({ ...mhd, onHand: 10, lowData: true, shelfLifeDays: 21 });
    expect(plan).toMatchObject({ rate: 0, quantity: 14, cap: null });
    expect(reorderSteps({ ...mhd, onHand: 10, lowData: true }, plan)).toContain(
      "Auffüllen bis 24 → 14 Stück",
    );
  });

  it("Haltbarkeit aus Erfahrung", () => {
    expect(averageShelfLife([80, 60, 71])).toBe(70);
    expect(averageShelfLife([])).toBeNull();
    expect(averageShelfLife([-3, 0])).toBeNull();
  });
});
