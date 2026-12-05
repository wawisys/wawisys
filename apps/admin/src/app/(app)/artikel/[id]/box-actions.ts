"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BoxError, saveBoxMonth, setProductBox, withTenant, type BoxConfig } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Abo-Boxen (S7): Box-Einstellung des Artikels und Inhalt je Monat. */

export interface BoxState {
  error?: string;
  notice?: string;
}

const boxSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("curated") }),
  z.object({
    kind: z.literal("pick"),
    categoryId: z.uuid("Bitte eine Kategorie wählen."),
    count: z.coerce
      .number()
      .int("Bitte eine ganze Zahl.")
      .min(1, "Mindestens 1.")
      .max(24, "Höchstens 24."),
  }),
]);

export async function saveBoxAction(_prev: BoxState, form: FormData): Promise<BoxState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  const parsed = boxSchema.safeParse({
    kind: form.get("kind"),
    categoryId: form.get("categoryId"),
    count: form.get("count"),
  });
  if (!id.success) return { error: "Artikel nicht gefunden." };
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const config: BoxConfig | null = parsed.data.kind === "none" ? null : parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) => setProductBox(tx, id.data, config));
  } catch (error) {
    if (error instanceof BoxError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${id.data}`);
  return { notice: "Box-Einstellung gespeichert." };
}

export async function saveBoxMonthAction(_prev: BoxState, form: FormData): Promise<BoxState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  if (!id.success) return { error: "Artikel nicht gefunden." };
  const month = String(form.get("month") ?? "");
  const items: { variantId: string; quantity: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const variantId = String(form.get(`variant${i}`) ?? "");
    if (!variantId) continue;
    if (!z.uuid().safeParse(variantId).success) return { error: "Bitte einen Artikel wählen." };
    items.push({ variantId, quantity: Number(form.get(`quantity${i}`) || "1") });
  }
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveBoxMonth(tx, tenant.tenantId, id.data, month, items),
    );
  } catch (error) {
    if (error instanceof BoxError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${id.data}`);
  return { notice: items.length > 0 ? "Inhalt gespeichert." : "Monat entfernt." };
}
