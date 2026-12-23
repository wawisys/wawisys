import { z } from "zod";

/*
 * Buchung aus dem Formular → Menge mit Vorzeichen. Wareneingang und Schwund werden als positive
 * Menge eingegeben, das Vorzeichen setzt der Grund; die Korrektur kommt mit Vorzeichen.
 */

export const STOCK_REASON_LABELS = {
  receipt: "Wareneingang",
  correction: "Korrektur",
  shrinkage: "Schwund",
  sale: "Verkauf",
  cancellation: "Storno",
  transfer: "Umbuchung",
  return: "Rücksendung",
} as const;

export const MAX_BOOKING = 100_000;

export const bookingSchema = z
  .object({
    variantId: z.uuid(),
    reason: z.enum(["receipt", "correction", "shrinkage"]),
    amount: z.coerce.number().int("Nur ganze Stück.").min(-MAX_BOOKING).max(MAX_BOOKING),
    note: z.string().trim().max(200).default(""),
    /** Ohne Angabe das Standard-Lager */
    warehouseId: z.uuid().nullish(),
  })
  .transform((b, ctx) => {
    const quantity =
      b.reason === "receipt"
        ? Math.abs(b.amount)
        : b.reason === "shrinkage"
          ? -Math.abs(b.amount)
          : b.amount;
    if (quantity === 0) {
      ctx.addIssue({ code: "custom", message: "Menge darf nicht 0 sein.", path: ["amount"] });
      return z.NEVER;
    }
    return {
      variantId: b.variantId,
      reason: b.reason,
      quantity,
      note: b.note,
      warehouseId: b.warehouseId ?? null,
    };
  });

export type BookingInput = z.input<typeof bookingSchema>;

/** Umbuchen zwischen zwei Lagern; Menge immer positiv */
export const transferSchema = z
  .object({
    variantId: z.uuid(),
    fromWarehouseId: z.uuid("Bitte das Lager wählen, aus dem die Ware kommt."),
    toWarehouseId: z.uuid("Bitte das Ziel-Lager wählen."),
    quantity: z.coerce
      .number()
      .int("Nur ganze Stück.")
      .min(1, "Menge muss mindestens 1 sein.")
      .max(MAX_BOOKING),
    note: z.string().trim().max(200).default(""),
  })
  .refine((t) => t.fromWarehouseId !== t.toWarehouseId, {
    message: "Bitte zwei verschiedene Lager wählen.",
    path: ["toWarehouseId"],
  });

export type TransferInput = z.input<typeof transferSchema>;
