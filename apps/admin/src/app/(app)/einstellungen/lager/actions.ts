"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteWarehouse,
  saveWarehouse,
  setRestockAlertsEnabled,
  setDefaultWarehouse,
  WAREHOUSE_NAME_MAX,
  WarehouseError,
  withTenant,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

const warehouseSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  name: z
    .string()
    .trim()
    .min(1, "Bitte einen Namen angeben.")
    .max(WAREHOUSE_NAME_MAX, `Name: höchstens ${WAREHOUSE_NAME_MAX} Zeichen.`),
  street: z.string().trim().max(120, "Straße: höchstens 120 Zeichen."),
  postalCode: z.string().trim().max(12, "PLZ: höchstens 12 Zeichen."),
  city: z.string().trim().max(80, "Ort: höchstens 80 Zeichen."),
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Land als Ländercode, z. B. DE."),
  sellable: z.boolean(),
});

function refresh() {
  revalidatePath("/einstellungen/lager");
  revalidatePath("/lager", "layout");
  revalidatePath("/artikel", "layout");
}

/** Lager anlegen oder ändern */
export async function saveWarehouseAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const parsed = warehouseSchema.safeParse({
    id: form.get("id") ?? "",
    name: form.get("name") ?? "",
    street: form.get("street") ?? "",
    postalCode: form.get("postalCode") ?? "",
    city: form.get("city") ?? "",
    country: String(form.get("country") ?? "DE") || "DE",
    sellable: form.get("sellable") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...input } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveWarehouse(tx, tenant.tenantId, input, id || undefined),
    );
  } catch (error) {
    if (error instanceof WarehouseError) return { error: error.message };
    throw error;
  }
  refresh();
  return { notice: id ? "Gespeichert." : `Lager „${input.name}“ angelegt.` };
}

export async function setDefaultWarehouseAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("settings:write");
  const id = z.uuid().parse(form.get("id"));
  await withTenant(db, tenant.tenantId, (tx) => setDefaultWarehouse(tx, id));
  refresh();
}

export async function deleteWarehouseAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Lager nicht gefunden." };
  try {
    await withTenant(db, tenant.tenantId, (tx) => deleteWarehouse(tx, id.data));
  } catch (error) {
    if (error instanceof WarehouseError) return { error: error.message };
    throw error;
  }
  refresh();
  return { notice: "Gelöscht." };
}

/** Mail „Wieder da“ (C15) im Shop anbieten; wer schon wartet, bekommt seine Mail auch nach dem Ausschalten */
export async function saveRestockAlertsAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const on = form.get("restockAlerts") === "on";
  await withTenant(db, tenant.tenantId, (tx) => setRestockAlertsEnabled(tx, on));
  revalidatePath("/einstellungen/lager");
  return {
    notice: on
      ? "Eingeschaltet – das Formular steht jetzt an ausverkauften Artikeln."
      : "Ausgeschaltet. Wer schon wartet, bekommt seine Mail noch.",
  };
}
