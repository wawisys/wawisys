"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  BatchError,
  bookStock,
  NegativeStockError,
  SetStockError,
  setMinStock,
  setStockBin,
  setBatchTracked,
  setBatchBestBefore,
  writeOffBatch,
  transferStock,
  withTenant,
  schema,
  eq,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { redirect } from "next/navigation";
import { parseBestBefore } from "@wawisys/db/batches";
import { bookingSchema, transferSchema, type BookingInput, type TransferInput } from "./rules";

export type BookingResult = { ok: true; onHand: number } | { ok: false; error: string };

export async function bookStockAction(input: BookingInput): Promise<BookingResult> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const onHand = await withTenant(db, tenant.tenantId, async (tx) => {
      // Chargenpflicht (M2): Wareneingang nur mit Charge
      if (parsed.data.reason === "receipt" && !parsed.data.batch) {
        const [row] = await tx
          .select({ tracked: schema.products.batchTracked })
          .from(schema.variants)
          .innerJoin(schema.products, eq(schema.products.id, schema.variants.productId))
          .where(eq(schema.variants.id, parsed.data.variantId));
        if (row?.tracked) throw new BatchError("Bitte die Charge angeben (Chargenpflicht).");
      }
      return bookStock(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id });
    });
    revalidatePath("/lager");
    revalidatePath("/artikel", "layout");
    revalidatePath("/");
    return { ok: true, onHand };
  } catch (error) {
    if (error instanceof NegativeStockError) {
      return { ok: false, error: "So viel ist nicht auf Lager – der Bestand würde negativ." };
    }
    if (error instanceof SetStockError || error instanceof BatchError)
      return { ok: false, error: error.message };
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
    if (error instanceof BatchError) return { ok: false, error: error.message };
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

const binSchema = z.object({
  variantId: z.uuid(),
  warehouseId: z.uuid(),
  bin: z.string().trim().max(40, "Höchstens 40 Zeichen."),
});

/** Lagerplatz (M1) setzen; leer entfernt ihn */
export async function setBinAction(
  variantId: string,
  warehouseId: string,
  bin: string,
): Promise<boolean> {
  const { tenant } = await requirePermission("stock:write");
  const parsed = binSchema.safeParse({ variantId, warehouseId, bin });
  if (!parsed.success) return false;
  await withTenant(db, tenant.tenantId, (tx) => setStockBin(tx, tenant.tenantId, parsed.data));
  revalidatePath("/lager");
  return true;
}

/* Chargen und MHD (Phase M2) */

export type BatchFormState = { error?: string; saved?: string };

/** Chargenpflicht am Artikel (gilt für alle Varianten) */
export async function setBatchTrackedAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const { tenant } = await requirePermission("stock:write");
  const productId = z.uuid().safeParse(form.get("productId"));
  if (!productId.success) return { error: "Artikel nicht gefunden." };
  const tracked = form.get("tracked") === "on";
  await withTenant(db, tenant.tenantId, (tx) => setBatchTracked(tx, productId.data, tracked));
  revalidatePath("/lager", "layout");
  return {
    saved: tracked
      ? "Chargenpflicht an: Wareneingänge brauchen jetzt Charge und MHD."
      : "Chargenpflicht aus. Vorhandene Chargen bleiben und werden weiter nach MHD verbraucht.",
  };
}

/** MHD einer Charge korrigieren */
export async function setBestBeforeAction(
  _prev: BatchFormState,
  form: FormData,
): Promise<BatchFormState> {
  const { tenant } = await requirePermission("stock:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return { error: "Charge nicht gefunden." };
  const bestBefore = parseBestBefore(String(form.get("bestBefore") ?? ""));
  if (bestBefore === "invalid") return { error: "MHD bitte als Datum, z. B. 31.12.2027." };
  try {
    await withTenant(db, tenant.tenantId, (tx) => setBatchBestBefore(tx, batchId.data, bestBefore));
  } catch (error) {
    if (error instanceof BatchError) return { error: error.message };
    throw error;
  }
  revalidatePath("/lager", "layout");
  return { saved: "MHD gespeichert." };
}

/** Restbestand einer Charge als Schwund ausbuchen */
export async function writeOffBatchAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("stock:write");
  const batchId = z.uuid().safeParse(form.get("batchId"));
  if (!batchId.success) return;
  const back = String(form.get("back") ?? "");
  await withTenant(db, tenant.tenantId, (tx) =>
    writeOffBatch(tx, tenant.tenantId, batchId.data, {
      note: "MHD abgelaufen – ausgebucht",
      userId: session.user.id,
    }),
  );
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  redirect(
    back.startsWith("/lager")
      ? `${back}${back.includes("?") ? "&" : "?"}ausgebucht=1`
      : "/lager/mhd?ausgebucht=1",
  );
}
