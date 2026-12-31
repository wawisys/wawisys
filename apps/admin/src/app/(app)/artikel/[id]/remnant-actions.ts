"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { REMNANT_MAX_PERCENT, RemnantError, setProductRemnant, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Restbestand für den KI Automat: Haken, Rabatt in Prozent und „Nie als Restposten“ (products:write) */

export interface RemnantState {
  error?: string;
  notice?: string;
}

const percentSchema = z.coerce
  .number({ error: "Rabatt bitte als Zahl." })
  .int("Rabatt in ganzen Prozent.")
  .min(1, "Rabatt mindestens 1 %.")
  .max(REMNANT_MAX_PERCENT, `Rabatt höchstens ${REMNANT_MAX_PERCENT} %.`);

export async function saveRemnantAction(
  _prev: RemnantState,
  form: FormData,
): Promise<RemnantState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  if (!id.success) return { error: "Artikel nicht gefunden." };
  const percent = percentSchema.safeParse(form.get("remnantPercent"));
  if (!percent.success) return { error: percent.error.issues[0]!.message };
  const remnant = form.get("remnant") === "on";
  const excluded = form.get("remnantExcluded") === "on";
  let found: boolean;
  try {
    found = await withTenant(db, tenant.tenantId, (tx) =>
      setProductRemnant(tx, id.data, remnant, percent.data, excluded),
    );
  } catch (error) {
    if (error instanceof RemnantError) return { error: error.message };
    throw error;
  }
  if (!found) return { error: "Artikel nicht gefunden." };
  revalidatePath(`/artikel/${id.data}`);
  revalidatePath("/automat/restposten");
  return {
    notice: remnant
      ? "Gespeichert – der KI Automat nimmt den Artikel als nächsten Restposten."
      : excluded
        ? "Gespeichert – der KI Automat schlägt den Artikel nie als Restposten vor."
        : "Gespeichert.",
  };
}
