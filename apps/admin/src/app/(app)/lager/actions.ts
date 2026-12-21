"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  bookStock,
  NegativeStockError,
  SetStockError,
  setMinStock,
  transferStock,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { bookingSchema, transferSchema, type BookingInput, type TransferInput } from "./rules";

export type BookingResult = { ok: true; onHand: number } | { ok: false; error: string };

export async function bookStockAction(input: BookingInput): Promise<BookingResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const onHand = await withTenant(db, tenant.tenantId, (tx) =>
      bookStock(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id }),
    );
    revalidatePath("/lager");
    revalidatePath("/artikel", "layout");
    revalidatePath("/");
    return { ok: true, onHand };
  } catch (error) {
    if (error instanceof NegativeStockError) {
      return { ok: false, error: "So viel ist nicht auf Lager – der Bestand würde negativ." };
    }
    if (error instanceof SetStockError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function transferStockAction(input: TransferInput): Promise<BookingResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      transferStock(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id }),
    );
  } catch (error) {
    if (error instanceof NegativeStockError)
      return { ok: false, error: "So viel liegt nicht im Ausgangslager." };
    throw error;
  }
  revalidatePath("/lager");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  return { ok: true, onHand: 0 };
}

const minStockSchema = z.object({
  variantId: z.uuid(),
  minStock: z.union([z.literal(""), z.coerce.number().int().min(0).max(1_000_000)]),
});

export async function setMinStockAction(variantId: string, value: string): Promise<boolean> {
  const { tenant } = await requirePermission("stock:write");
  const parsed = minStockSchema.safeParse({ variantId, minStock: value.trim() });
  if (!parsed.success) return false;
  const minStock = parsed.data.minStock === "" ? null : parsed.data.minStock;
  await withTenant(db, tenant.tenantId, (tx) => setMinStock(tx, parsed.data.variantId, minStock));
  revalidatePath("/lager");
  revalidatePath("/");
  return true;
}
