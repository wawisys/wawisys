import { describe, expect, it } from "vitest";
import {
  changeKind,
  grossCents,
  isBilling,
  isPlanId,
  netCents,
  paypalAmount,
  PLAN_LIMITS,
  PLANS,
  refundCents,
} from "./plans.js";

describe("Tarife", () => {
  it("netto wie auf der Website, brutto mit 19 % USt (ENTSCHEIDUNGEN.md, Punkt 33)", () => {
    expect(netCents("shop", "monthly")).toBe(1290);
    const gross = (["start", "shop", "team"] as const).flatMap((p) => [
      grossCents(p, "monthly"),
      grossCents(p, "yearly"),
    ]);
    expect(gross).toEqual([226, 1190, 1535, 11900, 3558, 29750]);
  });

  it("Beträge im Format von PayPal", () => {
    expect(paypalAmount(1290)).toBe("12.90");
    expect(paypalAmount(10000)).toBe("100.00");
  });

  it("prüft Eingaben aus Links", () => {
    expect(isPlanId("team")).toBe(true);
    expect(isPlanId("gold")).toBe(false);
    expect(isBilling("yearly")).toBe(true);
    expect(isBilling("weekly")).toBe(false);
  });
});

describe("Grenzen und Wechsel (T2)", () => {
  it("die Website verspricht dieselben Grenzen, die gelten", () => {
    for (const plan of PLANS) {
      const limits = PLAN_LIMITS[plan.id];
      const text = plan.features.join(" ");
      if (limits.ordersPerMonth !== null)
        expect(text).toContain(`${limits.ordersPerMonth} Bestellungen`);
      if (limits.products !== null) expect(text).toContain(`${limits.products} Artikel`);
      expect(text).toContain(`${limits.users} Nutzer`);
    }
  });

  it("höherer Tarif oder jährlich ist ein Upgrade, sonst Downgrade", () => {
    expect(
      changeKind({ plan: "start", billing: "yearly" }, { plan: "shop", billing: "monthly" }),
    ).toBe("upgrade");
    expect(
      changeKind({ plan: "shop", billing: "monthly" }, { plan: "shop", billing: "yearly" }),
    ).toBe("upgrade");
    expect(
      changeKind({ plan: "shop", billing: "yearly" }, { plan: "shop", billing: "monthly" }),
    ).toBe("downgrade");
    expect(
      changeKind({ plan: "team", billing: "monthly" }, { plan: "start", billing: "yearly" }),
    ).toBe("downgrade");
    expect(
      changeKind({ plan: "team", billing: "monthly" }, { plan: "team", billing: "monthly" }),
    ).toBe("same");
  });

  it("erstattet den nicht genutzten Rest, abgerundet", () => {
    const paid = new Date("2026-01-01T00:00:00Z");
    const until = new Date("2027-01-01T00:00:00Z");
    // Start jährlich, 11,90 € brutto, nach einem Viertel des Jahres
    const quarter = new Date(paid.getTime() + (until.getTime() - paid.getTime()) / 4);
    expect(refundCents(1190, paid, until, quarter)).toBe(892);
    expect(refundCents(1190, paid, until, paid)).toBe(1190);
    expect(refundCents(1190, paid, until, until)).toBe(0);
    expect(refundCents(1190, paid, until, new Date("2028-01-01T00:00:00Z"))).toBe(0);
    expect(refundCents(0, paid, until, quarter)).toBe(0);
  });
});
