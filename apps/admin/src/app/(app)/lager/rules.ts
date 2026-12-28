import { z } from "zod";
import { parseBestBefore } from "@wawisys/db/batches";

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
  production: "Fertigung",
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
    /** Chargen (M2): Zugang mit Nummer und MHD, Abgang aus einer bestimmten Charge */
    batchNumber: z.string().trim().max(40, "Charge: höchstens 40 Zeichen.").default(""),
    bestBefore: z.string().trim().max(20).default(""),
    batchId: z.uuid().nullish(),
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
    const bestBefore = parseBestBefore(b.bestBefore);
    if (bestBefore === "invalid") {
      ctx.addIssue({
        code: "custom",
        message: "MHD bitte als Datum, z. B. 31.12.2027.",
        path: ["bestBefore"],
      });
      return z.NEVER;
    }
    if (bestBefore && !b.batchNumber) {
      ctx.addIssue({ code: "custom", message: "Zum MHD fehlt die Charge.", path: ["batchNumber"] });
      return z.NEVER;
    }
    return {
      variantId: b.variantId,
      reason: b.reason,
      quantity,
      note: b.note,
      warehouseId: b.warehouseId ?? null,
      batch: quantity > 0 && b.batchNumber ? { number: b.batchNumber, bestBefore } : null,
      batchId: quantity < 0 ? (b.batchId ?? null) : null,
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
    batchId: z.uuid().nullish(),
  })
  .refine((t) => t.fromWarehouseId !== t.toWarehouseId, {
    message: "Bitte zwei verschiedene Lager wählen.",
    path: ["toWarehouseId"],
  });

export type TransferInput = z.input<typeof transferSchema>;
