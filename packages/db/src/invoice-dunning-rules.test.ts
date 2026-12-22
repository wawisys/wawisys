import { describe, expect, it } from "vitest";
import {
  checkCustomerTerms,
  checkInvoiceSettings,
  creditProblem,
  daysOverdue,
  DEFAULT_INVOICE_SETTINGS,
  dunningDeadline,
  dunningFee,
  dunningLabel,
  invoiceDueAt,
  nextDunningLevel,
  type InvoiceSettings,
} from "./dunning-rules.js";

/* Kauf auf Rechnung mit Mahnwesen (Phase O, Sprint O2) – reine Regeln */
const auto: InvoiceSettings = { ...DEFAULT_INVOICE_SETTINGS, enabled: true, autoDunning: true };
const due = new Date("2026-12-01T10:00:00Z");
const day = (n: number, hours = 0) => new Date(due.getTime() + (n * 24 + hours) * 3600_000);

describe("checkInvoiceSettings", () => {
  it("Standard ist gültig, Grenzen werden geprüft", () => {
    expect(checkInvoiceSettings(DEFAULT_INVOICE_SETTINGS)).toBeNull();
    expect(checkInvoiceSettings({ ...auto, termDays: 121 })).toMatch(/Zahlungsziel/);
    expect(checkInvoiceSettings({ ...auto, levels: 4 })).toMatch(/Mahnstufen/);
    expect(checkInvoiceSettings({ ...auto, firstDays: 0 })).toMatch(/Zahlungserinnerung/);
    expect(checkInvoiceSettings({ ...auto, intervalDays: 2 })).toMatch(/Zahlungsfrist/);
    expect(checkInvoiceSettings({ ...auto, fee: 4001 })).toMatch(/40,00/);
    expect(checkInvoiceSettings({ ...auto, termDays: 0, fee: 0 })).toBeNull();
  });

  it("Kundenbedingungen: leer heißt Standard bzw. ohne Limit", () => {
    expect(checkCustomerTerms({ paymentTermDays: null, creditLimit: null })).toBeNull();
    expect(checkCustomerTerms({ paymentTermDays: 30, creditLimit: 150000 })).toBeNull();
    expect(checkCustomerTerms({ paymentTermDays: 200, creditLimit: null })).toMatch(/Zahlungsziel/);
    expect(checkCustomerTerms({ paymentTermDays: null, creditLimit: -1 })).toMatch(/Kreditlimit/);
  });
});

describe("Stufen", () => {
  it("Namen je nach Anzahl der Stufen", () => {
    expect([1, 2, 3].map((l) => dunningLabel(l, 3))).toEqual([
      "Zahlungserinnerung",
      "1. Mahnung",
      "Letzte Mahnung",
    ]);
    expect([1, 2].map((l) => dunningLabel(l, 2))).toEqual(["Zahlungserinnerung", "Letzte Mahnung"]);
    expect(dunningLabel(1, 1)).toBe("Zahlungserinnerung");
  });

  it("Die Zahlungserinnerung kostet nichts, danach die Gebühr", () => {
    expect([1, 2, 3].map((l) => dunningFee(auto, l))).toEqual([0, 250, 250]);
  });

  it("Fälligkeit und Frist zählen in Tagen", () => {
    expect(invoiceDueAt(due, 14)).toEqual(day(14));
    expect(dunningDeadline(auto, due)).toEqual(day(10));
    expect(daysOverdue(due, day(0, 23))).toBe(0);
    expect(daysOverdue(due, day(3, 1))).toBe(3);
    expect(daysOverdue(null, day(3))).toBe(0);
  });
});

describe("nextDunningLevel", () => {
  const at = (level: number, dunningAt: Date | null, now: Date) =>
    nextDunningLevel(auto, { dueAt: due, level, dunningAt }, now);

  it("Erinnerung firstDays nach Fälligkeit, dann im Abstand der Frist", () => {
    expect(at(0, null, day(6, 23))).toBeNull();
    expect(at(0, null, day(7))).toBe(1);
    expect(at(1, day(7), day(16, 23))).toBeNull();
    expect(at(1, day(7), day(17))).toBe(2);
    expect(at(2, day(17), day(27))).toBe(3);
    expect(at(3, day(27), day(90))).toBeNull();
  });

  it("Eine Mahnung von Hand verschiebt die nächste Stufe", () => {
    // Am Tag 2 von Hand erinnert: die 1. Mahnung erst 10 Tage danach, nicht schon am Tag 7
    expect(at(1, day(2), day(7))).toBeNull();
    expect(at(1, day(2), day(12))).toBe(2);
  });

  it("Ohne Automatik oder ohne Fälligkeit nichts", () => {
    expect(
      nextDunningLevel(
        { ...auto, autoDunning: false },
        { dueAt: due, level: 0, dunningAt: null },
        day(30),
      ),
    ).toBeNull();
    expect(nextDunningLevel(auto, { dueAt: null, level: 0, dunningAt: null }, day(30))).toBeNull();
    expect(
      nextDunningLevel(
        { ...auto, levels: 1 },
        { dueAt: due, level: 1, dunningAt: day(7) },
        day(30),
      ),
    ).toBeNull();
  });
});

describe("creditProblem", () => {
  it("prüft offene Rechnungen plus diese Bestellung gegen das Limit", () => {
    expect(creditProblem(null, 1_000_000, 50_000)).toBeNull();
    expect(creditProblem(100_000, 60_000, 40_000)).toBeNull();
    expect(creditProblem(100_000, 60_000, 40_001)).toMatch(/Rahmen/);
    expect(creditProblem(0, 0, 1)).toMatch(/Rahmen/);
  });
});
