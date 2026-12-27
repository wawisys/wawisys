import { describe, expect, it } from "vitest";
import {
  AI_ADDON_AVAILABLE,
  aiAddonCents,
  changeKind,
  grossCents,
  isBilling,
  isPlanId,
  netCents,
  paypalAmount,
  PLAN_LIMITS,
  PLANS,
  refundCents,
  tariffLabel,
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

describe("Zusatzpaket „+ KI“", () => {
  it("kostet 5 / 9 / 12 € im Monat, jährlich 10 Monatspreise, und kommt auf den Tarif", () => {
    expect([4, 8, 12].map((r) => aiAddonCents(r as 4 | 8 | 12, "monthly"))).toEqual([
      500, 900, 1200,
    ]);
    expect([4, 8, 12].map((r) => aiAddonCents(r as 4 | 8 | 12, "yearly"))).toEqual([
      5000, 9000, 12000,
    ]);
    expect(aiAddonCents(0, "monthly")).toBe(0);
    expect(netCents("shop", "monthly", 8)).toBe(1290 + 900);
    expect(grossCents("shop", "monthly", 8)).toBe(Math.round(2190 * 1.19));
    expect(tariffLabel("team", 12)).toBe("Team + KI (12 Läufe)");
    expect(tariffLabel("shop")).toBe("Shop");
  });

  it("mehr Läufe gelten sofort, weniger zum Laufzeitende", () => {
    const shop = { plan: "shop" as const, billing: "monthly" as const };
    expect(changeKind({ ...shop, aiRuns: 0 }, { ...shop, aiRuns: 4 })).toBe("upgrade");
    expect(changeKind({ ...shop, aiRuns: 12 }, { ...shop, aiRuns: 8 })).toBe("downgrade");
    expect(changeKind({ ...shop, aiRuns: 8 }, { ...shop, aiRuns: 8 })).toBe("same");
  });

  it("ist noch nicht buchbar, bis der Automat läuft", () => {
    expect(AI_ADDON_AVAILABLE).toBe(false);
  });
});
