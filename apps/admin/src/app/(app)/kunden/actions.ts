"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createCustomer,
  customerEmailTaken,
  deleteCustomer,
  updateCustomer,
  withTenant,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import type { FormState } from "../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";
import { isUniqueViolation } from "@/lib/signup";
import { customerFromForm, customerSchema } from "./schema";

const EMAIL_TAKEN = "Diese E-Mail-Adresse gehört schon zu einem anderen Kunden.";

export async function saveCustomerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("customers:write");
  const id = z
    .uuid()
    .optional()
    .safeParse(form.get("id") || undefined);
  if (!id.success) return { error: "Ungültiger Kunde." };
  // Eingaben zurückgeben: React setzt das Formular nach der Aktion zurück, bei Fehlern
  // soll niemand alles neu tippen müssen
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === "string") values[key] = value;
  const parsed = customerSchema.safeParse(customerFromForm(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
    return { fieldErrors, error: "Bitte die markierten Felder prüfen.", values };
  }
  const input = parsed.data;

  let customerId = id.data;
  try {
    const result = await withTenant(db, tenant.tenantId, async (tx) => {
      if (input.email && (await customerEmailTaken(tx, input.email, customerId)))
        return "taken" as const;
      if (customerId) return (await updateCustomer(tx, customerId, input)) ? customerId : null;
      return (await createCustomer(tx, tenant.tenantId, input)).id;
    });
    if (result === "taken") return { fieldErrors: { email: EMAIL_TAKEN }, values };
    if (!result) return { error: "Diesen Kunden gibt es nicht mehr." };
    customerId = result;
  } catch (error) {
    if (isUniqueViolation(error)) return { fieldErrors: { email: EMAIL_TAKEN }, values };
    throw error;
  }
  revalidatePath("/kunden");
  redirect(`/kunden/${customerId}?${id.data ? "gespeichert" : "neu"}=1`);
}

export async function deleteCustomerAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("customers:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const { removed } = await withTenant(db, tenant.tenantId, (tx) => deleteCustomer(tx, id.data));
  await Promise.all(removed.map((image) => removeImage(STORAGE_ROOT, image).catch(() => {})));
  revalidatePath("/kunden");
  redirect("/kunden");
}
