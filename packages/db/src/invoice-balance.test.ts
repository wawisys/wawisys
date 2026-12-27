import { describe, expect, it } from "vitest";
import {
  checkInvoiceSettings,
  DEFAULT_INVOICE_SETTINGS,
  formatRate,
  interestRate,
  interestStart,
  invoiceBalance,
  isBusinessAddress,
} from "./dunning-rules.js";

/* Teilzahlungen und Verzugszinsen (Sprint O3) */
const DAY = 86_400_000;
const t0 = new Date("2027-01-10T10:00:00Z");
const at = (days: number) => new Date(t0.getTime() + days * DAY);

describe("Stand einer Rechnung", () => {
  it("ohne Zinsen: Zahlungen tilgen erst die Mahngebühr, dann die Rechnung", () => {
    expect(
      invoiceBalance({
        principal: 11900,
        fees: [{ at: at(10), amount: 250 }],
        payments: [{ at: at(12), amount: 5000 }],
        interestFrom: null,
        rate: null,
        asOf: at(20),
      }),
    ).toEqual({ open: 7150, principal: 7150, fees: 0, interest: 0, interestTotal: 0, paid: 5000 });
    // Zahlung nach dem Stichtag zählt noch nicht
    expect(
      invoiceBalance({
        principal: 11900,
        fees: [],
        payments: [{ at: at(30), amount: 5000 }],
        interestFrom: null,
        rate: null,
        asOf: at(20),
      }).open,
    ).toBe(11900);
  });

  it("Zinsen auf die offene Hauptforderung, Zahlung tilgt zuerst die Zinsen", () => {
    const base = { principal: 10000, fees: [], interestFrom: t0, rate: 10 };
    // 73 Tage = 0,2 Jahre × 10 % auf 100 € = 2 €
    expect(invoiceBalance({ ...base, payments: [], asOf: at(73) })).toMatchObject({
      open: 10200,
      interest: 200,
    });
    // 50 € am Tag 73: 2 € Zinsen, 48 € Hauptforderung → 52 € offen, weitere 0,2 Jahre = 1,04 €
    expect(
      invoiceBalance({ ...base, payments: [{ at: at(73), amount: 5000 }], asOf: at(146) }),
    ).toEqual({
      open: 5304,
      principal: 5200,
      fees: 0,
      interest: 104,
      interestTotal: 304,
      paid: 5000,
    });
    // Alles bezahlt → nichts mehr offen, keine Zinsen danach
    expect(
      invoiceBalance({ ...base, payments: [{ at: at(73), amount: 10200 }], asOf: at(146) }).open,
    ).toBe(0);
    // Vor Beginn der Verzinsung keine Zinsen
    expect(invoiceBalance({ ...base, interestFrom: at(73), payments: [], asOf: at(73) }).open).toBe(
      10000,
    );
  });

  it("Zinssatz nach § 288 BGB, Einstellungen", () => {
    const on = { interestEnabled: true, baseRate: 127 };
    expect(interestRate(on, true)).toBeCloseTo(10.27);
    expect(interestRate(on, false)).toBeCloseTo(6.27);
    expect(interestRate({ interestEnabled: true, baseRate: -88 }, false)).toBeCloseTo(4.12);
    expect(interestRate({ interestEnabled: false, baseRate: 127 }, true)).toBeNull();
    expect(interestRate({ interestEnabled: true, baseRate: null }, true)).toBeNull();
    expect(formatRate(10.27)).toBe("10,27 %");
    expect(interestStart(t0)).toEqual(at(1));
    expect(interestStart(null)).toBeNull();
    expect(isBusinessAddress({ company: "Muster KG" })).toBe(true);
    expect(isBusinessAddress({ company: " " })).toBe(false);
    expect(isBusinessAddress({})).toBe(false);
    expect(checkInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS, interestEnabled: true })).toBe(
      "Für Verzugszinsen bitte den aktuellen Basiszinssatz eintragen.",
    );
    expect(
      checkInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS, interestEnabled: true, baseRate: 127 }),
    ).toBeNull();
    expect(checkInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS, baseRate: 1001 })).toBe(
      "Basiszinssatz: −10,00 bis 10,00 %.",
    );
  });
});
