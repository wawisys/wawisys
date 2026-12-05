import { describe, expect, it } from "vitest";
import {
  allocateDiscount,
  applyDiscountCode,
  describeDiscountCode,
  discountProblem,
  normalizeDiscountCode,
  type DiscountRule,
} from "./discount-rules.js";

const rule = (extra: Partial<DiscountRule> = {}): DiscountRule => ({
  code: "WILLKOMMEN10",
  kind: "percent",
  value: 10,
  minSubtotal: null,
  startsAt: null,
  endsAt: null,
  active: true,
  ...extra,
});

describe("Rabattcodes ohne Datenbank", () => {
  it("Eingabe wird zur gespeicherten Form", () => {
    expect(normalizeDiscountCode(" willkommen 10 ")).toBe("WILLKOMMEN10");
    expect(describeDiscountCode({ kind: "percent", value: 10 })).toBe("10 %");
    expect(describeDiscountCode({ kind: "amount", value: 500 })).toMatch(/^5,00\s€$/);
    expect(describeDiscountCode({ kind: "free_shipping", value: 0 })).toBe("Gratisversand");
  });

  it("nennt den Grund, wenn der Code nicht gilt", () => {
    const now = new Date("2026-11-01T12:00:00Z");
    expect(discountProblem(rule(), 1000, now)).toBeNull();
    expect(discountProblem(rule({ active: false }), 1000, now)).toBe(
      "Dieser Code ist nicht gültig.",
    );
    expect(discountProblem(rule({ endsAt: new Date("2026-11-01T00:00:00Z") }), 1000, now)).toBe(
      "Dieser Code ist abgelaufen.",
    );
    expect(discountProblem(rule({ startsAt: new Date("2026-11-30T23:00:00Z") }), 1000, now)).toBe(
      "Dieser Code gilt erst ab 01.12.2026.",
    );
    expect(discountProblem(rule({ minSubtotal: 3000 }), 2550, now)).toMatch(
      /^Dieser Code gilt ab 30,00\s€ Warenwert – es fehlen noch 4,50\s€\.$/,
    );
  });

  it("verteilt genau, nach Wert, nie über eine Zeile hinaus", () => {
    expect(allocateDiscount(100, [100, 100, 100])).toEqual([34, 33, 33]);
    expect(allocateDiscount(1000, [2380, 1070])).toEqual([690, 310]);
    expect(allocateDiscount(5000, [2380, 1070])).toEqual([2380, 1070]);
    expect(allocateDiscount(0, [2380])).toEqual([0]);
    expect(allocateDiscount(7, [0, 10])).toEqual([0, 7]);
    for (const [amount, weights] of [
      [999, [333, 334, 1, 2000]],
      [1, [5, 5]],
      [12345, [9999, 9999, 9999]],
    ] as const) {
      const parts = allocateDiscount(amount, [...weights]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(amount);
      parts.forEach((p, i) => expect(p).toBeLessThanOrEqual(weights[i]!));
    }
  });

  it("Prozent, Betrag bis 0, Gratisversand", () => {
    expect(applyDiscountCode(rule(), [2380, 1070])).toMatchObject({
      discount: 345,
      lines: [238, 107],
      freeShipping: false,
    });
    expect(applyDiscountCode(rule({ kind: "amount", value: 10000 }), [2380])).toMatchObject({
      discount: 2380,
      lines: [2380],
    });
    expect(applyDiscountCode(rule({ kind: "free_shipping", value: 0 }), [2380])).toMatchObject({
      discount: 0,
      lines: [0],
      freeShipping: true,
    });
  });
});
