import { describe, expect, it } from "vitest";
import { checkShipment, completesOrder, openQuantity, remainingLines } from "./shipment-rules.js";

const items = [
  { id: "a", quantity: 3, shipped: 1 },
  { id: "b", quantity: 1, shipped: 0 },
  { id: "c", quantity: 2, shipped: 2 },
];

describe("Teillieferungen – Regeln", () => {
  it("rechnet offene Mengen und den Rest", () => {
    expect(items.map(openQuantity)).toEqual([2, 1, 0]);
    expect(remainingLines(items)).toEqual([
      { orderItemId: "a", quantity: 2 },
      { orderItemId: "b", quantity: 1 },
    ]);
  });

  it("lässt Mengen 0 weg und fasst doppelte Positionen zusammen", () => {
    expect(
      checkShipment(items, [
        { orderItemId: "a", quantity: 1 },
        { orderItemId: "a", quantity: 1 },
        { orderItemId: "b", quantity: 0 },
      ]),
    ).toEqual({ ok: true, lines: [{ orderItemId: "a", quantity: 2 }] });
  });

  it("lehnt zu viel, Fremdes, Bruchzahlen und leere Sendungen ab", () => {
    const error = (lines: { orderItemId: string; quantity: number }[]) => {
      const r = checkShipment(items, lines);
      return r.ok ? null : r.error;
    };
    expect(error([{ orderItemId: "a", quantity: 3 }])).toBe(
      "Höchstens 2 Stück sind bei einer Position noch offen.",
    );
    expect(error([{ orderItemId: "c", quantity: 1 }])).toBe(
      "Eine Position ist schon vollständig versendet.",
    );
    expect(error([{ orderItemId: "x", quantity: 1 }])).toBe(
      "Diese Position gehört nicht zur Bestellung.",
    );
    expect(error([{ orderItemId: "a", quantity: 1.5 }])).toBe(
      "Mengen bitte als ganze Zahlen ab 0 angeben.",
    );
    expect(error([{ orderItemId: "a", quantity: Number.NaN }])).toBe(
      "Mengen bitte als ganze Zahlen ab 0 angeben.",
    );
    expect(error([{ orderItemId: "a", quantity: 0 }])).toBe(
      "Bitte mindestens eine Menge eintragen.",
    );
  });

  it("erkennt die letzte Sendung", () => {
    expect(completesOrder(items, [{ orderItemId: "a", quantity: 2 }])).toBe(false);
    expect(
      completesOrder(items, [
        { orderItemId: "a", quantity: 2 },
        { orderItemId: "b", quantity: 1 },
      ]),
    ).toBe(true);
  });
});
