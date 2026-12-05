import { describe, expect, it } from "vitest";
import { bookingSchema, transferSchema } from "./rules";

const id = "8d38e8a3-72e6-421f-b114-1e73f6bf8315";

describe("bookingSchema", () => {
  it("setzt das Vorzeichen nach Grund", () => {
    expect(bookingSchema.parse({ variantId: id, reason: "receipt", amount: -10 }).quantity).toBe(
      10,
    );
    expect(bookingSchema.parse({ variantId: id, reason: "shrinkage", amount: 3 }).quantity).toBe(
      -3,
    );
    expect(bookingSchema.parse({ variantId: id, reason: "correction", amount: -2 }).quantity).toBe(
      -2,
    );
  });

  it("lehnt 0, Bruchteile und Verkauf von Hand ab", () => {
    expect(
      bookingSchema.safeParse({ variantId: id, reason: "correction", amount: 0 }).success,
    ).toBe(false);
    expect(bookingSchema.safeParse({ variantId: id, reason: "receipt", amount: 1.5 }).success).toBe(
      false,
    );
    expect(bookingSchema.safeParse({ variantId: id, reason: "sale", amount: -1 }).success).toBe(
      false,
    );
  });
});

describe("transferSchema", () => {
  const other = "1c0f6f0e-6a55-4d39-9c3e-1d1e4a8f0b77";
  it("braucht zwei verschiedene Lager und eine positive Menge", () => {
    const base = { variantId: id, fromWarehouseId: id, toWarehouseId: other, quantity: 3 };
    expect(transferSchema.parse(base).quantity).toBe(3);
    expect(transferSchema.safeParse({ ...base, toWarehouseId: id }).success).toBe(false);
    expect(transferSchema.safeParse({ ...base, quantity: 0 }).success).toBe(false);
    expect(transferSchema.safeParse({ ...base, quantity: -2 }).success).toBe(false);
  });
});
