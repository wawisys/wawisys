"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createLabels, isProviderError, type BulkResult } from "@/lib/labels";
import { MAX_LABELS_PER_PDF } from "@/lib/sendcloud";
import { requirePermission } from "@/lib/session";

export type BulkLabelState = { error?: string; result?: BulkResult };

/** Sammeletiketten für die angehakten Bestellungen (höchstens 20 auf einmal) */
export async function createLabelsAction(
  _prev: BulkLabelState,
  form: FormData,
): Promise<BulkLabelState> {
  const { tenant, session } = await requirePermission("orders:ship");
  const ids = z
    .array(z.uuid())
    .min(1, "Bitte mindestens eine Bestellung anhaken.")
    .max(MAX_LABELS_PER_PDF, `Höchstens ${MAX_LABELS_PER_PDF} Bestellungen auf einmal.`)
    .safeParse(form.getAll("ids"));
  if (!ids.success) return { error: ids.error.issues[0]!.message };
  try {
    const result = await createLabels(tenant.tenantId, [...new Set(ids.data)], {
      markShipped: form.get("markShipped") === "on",
      userId: session.user.id,
    });
    revalidatePath("/bestellungen", "layout");
    revalidatePath("/");
    return { result };
  } catch (error) {
    if (isProviderError(error)) return { error: error.message };
    throw error;
  }
}
