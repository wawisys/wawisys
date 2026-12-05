"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelLabel, createLabel, isProviderError } from "@/lib/labels";
import { requirePermission } from "@/lib/session";
import type { OrderActionState } from "../actions";

const createSchema = z.object({
  orderId: z.uuid(),
  optionCode: z.string().trim().max(120),
  optionName: z.string().trim().max(160),
  weight: z.coerce
    .number({ error: "Gewicht in Gramm eingeben." })
    .int("Gewicht in ganzen Gramm.")
    .min(1, "Gewicht: mindestens 1 g.")
    .max(70_000, "Gewicht: höchstens 70 kg je Paket."),
  markShipped: z.boolean(),
  test: z.boolean(),
});

function refresh(orderId: string) {
  revalidatePath(`/bestellungen/${orderId}`);
  revalidatePath("/bestellungen");
}

/** Etikett erstellen (Recht „versenden“) */
export async function createLabelAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant, session } = await requirePermission("orders:ship");
  const parsed = createSchema.safeParse({
    orderId: form.get("orderId"),
    optionCode: form.get("optionCode") ?? "",
    optionName: form.get("optionName") ?? "",
    weight: form.get("weight"),
    markShipped: form.get("markShipped") === "on",
    test: form.get("test") === "1",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { orderId, optionCode, optionName, weight, markShipped, test } = parsed.data;
  if (!test && !optionCode) return { error: "Bitte eine Versandart wählen." };
  try {
    const { label, shipped } = await createLabel(tenant.tenantId, {
      orderId,
      optionCode,
      optionName: optionName || optionCode,
      weightGrams: weight,
      markShipped,
      userId: session.user.id,
    });
    refresh(orderId);
    return {
      message: shipped
        ? `Etikett erstellt${label.trackingNumber ? ` (${label.trackingNumber})` : ""} – als versendet markiert, der Kunde bekommt eine Mail.`
        : `Etikett erstellt${label.trackingNumber ? ` (${label.trackingNumber})` : ""}.`,
    };
  } catch (error) {
    if (isProviderError(error)) return { error: error.message };
    throw error;
  }
}

export async function cancelLabelAction(
  _prev: OrderActionState,
  form: FormData,
): Promise<OrderActionState> {
  const { tenant } = await requirePermission("orders:ship");
  const ids = z
    .object({ orderId: z.uuid(), labelId: z.uuid() })
    .safeParse({ orderId: form.get("orderId"), labelId: form.get("labelId") });
  if (!ids.success) return { error: "Etikett nicht gefunden." };
  try {
    const outcome = await cancelLabel(tenant.tenantId, ids.data.labelId);
    refresh(ids.data.orderId);
    return {
      message:
        outcome === "queued"
          ? "Storno beantragt – Sendcloud storniert, sobald der Versanddienst zustimmt."
          : "Etikett storniert.",
    };
  } catch (error) {
    if (isProviderError(error)) return { error: error.message };
    throw error;
  }
}
