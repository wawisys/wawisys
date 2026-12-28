"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_SET_COMPONENTS, saveSet, SetError, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Sets (Phase J): Artikel zum Set machen und seinen Inhalt festlegen – oder zurück. */

export interface SetState {
  error?: string;
  notice?: string;
}

const rowSchema = z.object({
  variantId: z.uuid("Bitte einen Artikel wählen."),
  quantity: z.coerce
    .number("Bitte eine Menge angeben.")
    .int("Bitte eine ganze Zahl.")
    .min(1, "Menge mindestens 1.")
    .max(999, "Menge höchstens 999."),
});

export async function saveSetAction(_prev: SetState, form: FormData): Promise<SetState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  if (!id.success) return { error: "Artikel nicht gefunden." };
  const isSet = form.get("isSet") === "on";
  // Fertigung: vorproduziert = Inhalt ist das Rezept, eigener Bestand
  const assembled = isSet && form.get("mode") === "assembled";
  // Inhalt je Set-Variante (J3); Varianten ohne Inhalt bleiben leer und sind nicht bestellbar
  const contents: Record<string, z.infer<typeof rowSchema>[]> = {};
  if (isSet) {
    const setVariants = form.getAll("setVariant").map(String);
    if (setVariants.length === 0 || setVariants.some((v) => !z.uuid().safeParse(v).success))
      return { error: "Variante nicht gefunden." };
    let total = 0;
    for (const [k, setVariant] of setVariants.entries()) {
      const items: z.infer<typeof rowSchema>[] = [];
      for (let i = 0; i < MAX_SET_COMPONENTS; i++) {
        const variantId = String(form.get(`variant${k}_${i}`) ?? "");
        if (!variantId) continue;
        const row = rowSchema.safeParse({
          variantId,
          quantity: form.get(`quantity${k}_${i}`) || "1",
        });
        if (!row.success)
          return {
            error: `${setVariants.length > 1 ? `Variante ${k + 1}, ` : ""}Zeile ${i + 1}: ${row.error.issues[0]!.message}`,
          };
        items.push(row.data);
      }
      contents[setVariant] = items;
      total += items.length;
    }
    if (total === 0) return { error: "Bitte mindestens einen Inhalt wählen." };
  }
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveSet(tx, tenant.tenantId, id.data, isSet ? contents : null, { assembled }),
    );
  } catch (error) {
    if (error instanceof SetError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${id.data}`);
  revalidatePath("/artikel");
  revalidatePath("/lager", "layout");
  return {
    notice: !isSet
      ? "Der Artikel ist kein Set mehr."
      : assembled
        ? "Gespeichert – vorproduziert. Gefertigt wird im Lagerjournal."
        : "Set gespeichert.",
  };
}
