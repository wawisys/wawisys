"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { REMNANT_MAX_PERCENT, setProductRemnant, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Restbestand für den KI Automat: Haken und Rabatt in Prozent (Recht products:write) */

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
  const found = await withTenant(db, tenant.tenantId, (tx) =>
    setProductRemnant(tx, id.data, remnant, percent.data),
  );
  if (!found) return { error: "Artikel nicht gefunden." };
  revalidatePath(`/artikel/${id.data}`);
  return {
    notice: remnant
      ? "Gespeichert – der KI Automat nimmt den Artikel in einer Woche ohne passende MHD-Charge."
      : "Gespeichert.",
  };
}
