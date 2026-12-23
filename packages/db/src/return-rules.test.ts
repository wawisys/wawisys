import { describe, expect, it } from "vitest";
import { sample } from "./e-invoice.test.js";
import {
  creditNoteData,
  formatCreditNoteNumber,
  lineRefund,
  planReturn,
  remaining,
  refundSentence,
  ReturnRuleError,
} from "./return-rules.js";

/* Rücksendungen und Gutschriften (Sprint C8) ohne Datenbank */

// 3 Stück à 10 €, 3 € Rabattanteil auf die Zeile; 1 Geschenk; 4,90 € Versand
const items = [
  { id: "a", quantity: 3, lineTotal: 3000, discount: 300 },
  { id: "g", quantity: 1, lineTotal: 0, discount: 0, gift: true },
];
const order = { shippingCost: 490, items };
const none = { lines: [], shipping: 0 };

describe("Rücksendung", () => {
  it("erstattet anteilig nach Rabatt, die letzte Rücksendung bekommt den Rest", () => {
    const left = remaining(items, []).get("a")!;
    expect(left).toEqual({ quantity: 3, amount: 2700 });
    expect(lineRefund(items[0]!, 1, left)).toBe(900);
    // 2700 / 3 ohne Rest – mit krummem Rabatt: 3000 - 100 = 2900 → 967, 967, 966
    const odd = { id: "o", quantity: 3, lineTotal: 3000, discount: 100 };
    const one = lineRefund(odd, 1, remaining([odd], []).get("o")!);
    const two = lineRefund(
      odd,
      1,
      remaining([odd], [{ orderItemId: "o", quantity: 1, amount: one }]).get("o")!,
    );
    const rest = remaining(
      [odd],
      [
        { orderItemId: "o", quantity: 1, amount: one },
        { orderItemId: "o", quantity: 1, amount: two },
      ],
    ).get("o")!;
    expect([one, two, lineRefund(odd, 1, rest)]).toEqual([967, 967, 966]);
  });

  it("prüft Mengen, Positionen und Versand", () => {
    const plan = planReturn(
      {
        lines: [
          { orderItemId: "a", quantity: 2, restock: true },
          { orderItemId: "g", quantity: 1, restock: false },
          { orderItemId: "a", quantity: 0, restock: true },
        ].slice(0, 2),
        shipping: 490,
      },
      order,
      none,
    );
    expect(plan.itemsAmount).toBe(1800);
    expect(plan.lines.map((l) => l.amount)).toEqual([1800, 0]);
    expect(plan.shipping).toBe(490);

    expect(() => planReturn({ lines: [], shipping: 0 }, order, none)).toThrow(/mindestens eine/);
    expect(() =>
      planReturn(
        { lines: [{ orderItemId: "x", quantity: 1, restock: true }], shipping: 0 },
        order,
        none,
      ),
    ).toThrow(/gehört nicht/);
    expect(() =>
      planReturn(
        { lines: [{ orderItemId: "a", quantity: 4, restock: true }], shipping: 0 },
        order,
        none,
      ),
    ).toThrow(/höchstens 3 Stück/);
    expect(() =>
      planReturn(
        { lines: [{ orderItemId: "a", quantity: 1, restock: true }], shipping: 100 },
        order,
        { lines: [], shipping: 490 },
      ),
    ).toThrow(/höchstens 0,00 €/);
    expect(() =>
      planReturn(
        {
          lines: [
            { orderItemId: "a", quantity: 1, restock: true },
            { orderItemId: "a", quantity: 1, restock: true },
          ],
          shipping: 0,
        },
        order,
        none,
      ),
    ).toThrow(ReturnRuleError);
  });

  it("Gutschrift: Bezug, Rabatt als Abschlag, Steuer wie die Rechnung", () => {
    const invoice = {
      displayNumber: "RE-00042",
      issuedAt: new Date("2026-12-01T10:00:00Z"),
      data: sample(),
    };
    const data = creditNoteData(
      invoice,
      [
        {
          sku: "A",
          title: "Zange",
          label: "",
          quantity: 1,
          unitPrice: 1000,
          taxRate: 19,
          amount: 900,
        },
      ],
      490,
      { status: "refunded", at: new Date("2026-12-23T10:00:00Z"), reason: "withdrawal" },
    );
    expect(data.creditNote).toEqual({
      invoiceNumber: "RE-00042",
      invoiceDate: "2026-12-01",
      refund: "refunded",
      reason: "Widerruf",
    });
    expect(data.discount?.gross).toBe(100);
    expect(data.total.gross).toBe(1390);
    expect(data.taxGroups).toEqual([{ rate: 19, gross: 1390, tax: 222, net: 1168 }]);
    expect(data.payment.paidAt).toBe("2026-12-23");
    expect(data.seller).toEqual(invoice.data.seller);
  });

  it("Nummern und Sätze", () => {
    expect(formatCreditNoteNumber(7, false)).toBe("GS-00007");
    expect(formatCreditNoteNumber(7, true)).toBe("TEST-GS-00007");
    expect(refundSentence("refunded", "paypal", "2026-12-23")).toBe(
      "Der Betrag wurde am 23.12.2026 über PayPal erstattet.",
    );
    expect(refundSentence("credited", "invoice", null)).toMatch(/offenen Rechnung/);
    expect(refundSentence("manual", "prepayment", null)).toMatch(/überwiesen/);
  });
});
