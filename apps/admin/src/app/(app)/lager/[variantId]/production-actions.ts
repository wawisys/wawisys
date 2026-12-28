"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  disassemble,
  laterBestBeforeNotice,
  MAX_PRODUCTION,
  produce,
  ProductionError,
  withTenant,
} from "@wawisys/db";
import { parseBestBefore } from "@wawisys/db/batches";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Fertigung: vorproduzierte Sets aus ihrem Rezept fertigen oder wieder zerlegen. */

export interface ProductionState {
  error?: string;
  saved?: string;
  notice?: string;
}

const quantity = z.coerce
  .number("Bitte eine Menge angeben.")
  .int("Nur ganze Stück.")
  .min(1, "Menge mindestens 1.")
  .max(MAX_PRODUCTION, `Höchstens ${MAX_PRODUCTION.toLocaleString("de-DE")} Stück je Fertigung.`);

const produceSchema = z.object({
  variantId: z.uuid("Artikel nicht gefunden."),
  quantity,
  warehouseId: z.union([z.uuid("Lager nicht gefunden."), z.literal("")]).default(""),
  batchNumber: z.string().trim().max(40, "Charge: höchstens 40 Zeichen.").default(""),
  bestBefore: z.string().trim().max(20).default(""),
  note: z.string().trim().max(200, "Notiz: höchstens 200 Zeichen.").default(""),
});

const field = (form: FormData, name: string) => form.get(name) ?? undefined;

export async function produceAction(
  _prev: ProductionState,
  form: FormData,
): Promise<ProductionState> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = produceSchema.safeParse({
    variantId: field(form, "variantId"),
    quantity: field(form, "quantity"),
    warehouseId: field(form, "warehouseId"),
    batchNumber: field(form, "batchNumber"),
    bestBefore: field(form, "bestBefore"),
    note: field(form, "note"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const bestBefore = parseBestBefore(parsed.data.bestBefore);
  if (bestBefore === "invalid") return { error: "MHD bitte als Datum, z. B. 31.12.2027." };
  try {
    const result = await withTenant(db, tenant.tenantId, (tx) =>
      produce(tx, tenant.tenantId, {
        variantId: parsed.data.variantId,
        quantity: parsed.data.quantity,
        warehouseId: parsed.data.warehouseId || null,
        batch: parsed.data.batchNumber ? { number: parsed.data.batchNumber, bestBefore } : null,
        note: parsed.data.note,
        userId: session.user.id,
      }),
    );
    revalidatePath("/lager", "layout");
    revalidatePath("/artikel", "layout");
    revalidatePath("/");
    return {
      saved: `${parsed.data.quantity} Stück gefertigt.`,
      notice:
        result.laterThanContents && result.earliestBestBefore
          ? laterBestBeforeNotice(result.earliestBestBefore)
          : undefined,
    };
  } catch (error) {
    if (error instanceof ProductionError) return { error: error.message };
    throw error;
  }
}

export async function disassembleAction(
  _prev: ProductionState,
  form: FormData,
): Promise<ProductionState> {
  const { session, tenant } = await requirePermission("stock:write");
  const parsed = z
    .object({ productionId: z.uuid("Fertigung nicht gefunden."), quantity })
    .safeParse({ productionId: field(form, "productionId"), quantity: field(form, "quantity") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      disassemble(tx, tenant.tenantId, { ...parsed.data, userId: session.user.id }),
    );
  } catch (error) {
    if (error instanceof ProductionError) return { error: error.message };
    throw error;
  }
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
  revalidatePath("/");
  return { saved: `${parsed.data.quantity} Stück zerlegt – die Inhalte sind zurückgebucht.` };
}
