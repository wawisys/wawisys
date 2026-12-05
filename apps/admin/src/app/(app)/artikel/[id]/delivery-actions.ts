"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BoxError, setProductDelivery, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* Lieferart des Artikels (S8): versendet oder ohne Versand (Mitgliedschaft); nur für Mitglieder. */

export interface DeliveryState {
  error?: string;
  notice?: string;
}

const deliverySchema = z.enum(["ship", "none"], { error: "Bitte eine Lieferart wählen." });

export async function saveDeliveryAction(
  _prev: DeliveryState,
  form: FormData,
): Promise<DeliveryState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  const delivery = deliverySchema.safeParse(form.get("delivery"));
  if (!id.success) return { error: "Artikel nicht gefunden." };
  if (!delivery.success) return { error: delivery.error.issues[0]!.message };
  try {
    const found = await withTenant(db, tenant.tenantId, (tx) =>
      setProductDelivery(tx, id.data, delivery.data, form.get("membersOnly") === "on"),
    );
    if (!found) return { error: "Artikel nicht gefunden." };
  } catch (error) {
    if (error instanceof BoxError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${id.data}`);
  return { notice: "Gespeichert." };
}
