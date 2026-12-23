"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  CustomerGroupError,
  deleteCustomerGroup,
  getCustomerGroup,
  grossPrice,
  removeGroupPrice,
  saveCustomerGroup,
  schema,
  setCustomerGroup,
  setGroupPrice,
  withTenant,
  eq,
} from "@wawisys/db";
import { parsePrice } from "@wawisys/db/catalog";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* B2B-Preise (Sprint C12): Kundengruppen, feste Preise, Zuordnung der Kunden. */

export interface GroupFormState {
  error?: string;
  saved?: string;
}

const groupSchema = z.object({
  id: z.union([z.literal(""), z.uuid("Ungültige Gruppe.")]),
  name: z
    .string()
    .trim()
    .min(1, "Bitte gib der Gruppe einen Namen.")
    .max(60, "Der Name darf höchstens 60 Zeichen haben."),
  percent: z
    .string()
    .trim()
    .transform((v) => (v === "" ? 0 : Number(v.replace(",", "."))))
    .refine((v) => Number.isInteger(v) && v >= 0 && v <= 90, {
      message: "Rabatt: eine ganze Zahl von 0 bis 90 Prozent.",
    }),
  showNet: z.boolean(),
});

export async function saveGroupAction(
  _prev: GroupFormState,
  form: FormData,
): Promise<GroupFormState> {
  const { tenant } = await requirePermission("customers:write");
  const parsed = groupSchema.safeParse({
    id: String(form.get("id") ?? ""),
    name: String(form.get("name") ?? ""),
    percent: String(form.get("percent") ?? ""),
    showNet: form.get("showNet") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { id, ...input } = parsed.data;
  let saved: string;
  try {
    saved = await withTenant(db, tenant.tenantId, (tx) =>
      saveCustomerGroup(tx, tenant.tenantId, input, id || undefined),
    );
  } catch (error) {
    if (error instanceof CustomerGroupError) return { error: error.message };
    throw error;
  }
  revalidatePath("/kunden/gruppen");
  if (!id) redirect(`/kunden/gruppen/${saved}?neu=1`);
  revalidatePath(`/kunden/gruppen/${id}`);
  return { saved: "Gespeichert." };
}

export async function deleteGroupAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("customers:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteCustomerGroup(tx, id.data));
  revalidatePath("/kunden/gruppen");
  redirect("/kunden/gruppen?geloescht=1");
}

/**
 * Festen Preis per Artikelnummer. Bei Gruppen mit Nettopreisen gibt der Händler netto ein; gespeichert
 * wird brutto mit dem Steuersatz der Variante.
 */
export async function setPriceAction(
  _prev: GroupFormState,
  form: FormData,
): Promise<GroupFormState> {
  const { tenant } = await requirePermission("customers:write");
  const groupId = z.uuid().safeParse(form.get("groupId"));
  if (!groupId.success) return { error: "Ungültige Gruppe." };
  const sku = String(form.get("sku") ?? "").trim();
  if (!sku || sku.length > 100) return { error: "Bitte gib eine Artikelnummer an." };
  const cents = parsePrice(String(form.get("price") ?? ""));
  if (cents === null) return { error: "Bitte gib einen Preis wie 12,50 ein." };
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      const group = await getCustomerGroup(tx, groupId.data);
      if (!group) throw new CustomerGroupError("Diese Gruppe gibt es nicht mehr.");
      const [variant] = await tx
        .select({ taxRate: schema.variants.taxRate })
        .from(schema.variants)
        .where(eq(schema.variants.sku, sku));
      if (!variant) throw new CustomerGroupError(`Keine Variante mit der Artikelnummer „${sku}“.`);
      const gross = group.showNet ? grossPrice(cents, variant.taxRate) : cents;
      await setGroupPrice(tx, tenant.tenantId, group.id, sku, gross);
    });
  } catch (error) {
    if (error instanceof CustomerGroupError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/kunden/gruppen/${groupId.data}`);
  return { saved: `Preis für ${sku} gespeichert.` };
}

export async function removePriceAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("customers:write");
  const groupId = z.uuid().safeParse(form.get("groupId"));
  const variantId = z.uuid().safeParse(form.get("variantId"));
  if (!groupId.success || !variantId.success) return;
  await withTenant(db, tenant.tenantId, (tx) => removeGroupPrice(tx, groupId.data, variantId.data));
  revalidatePath(`/kunden/gruppen/${groupId.data}`);
}

/** Kunde einer Gruppe zuordnen (Kundenseite) */
export async function setCustomerGroupAction(
  _prev: GroupFormState,
  form: FormData,
): Promise<GroupFormState> {
  const { tenant } = await requirePermission("customers:write");
  const customerId = z.uuid().safeParse(form.get("customerId"));
  const raw = String(form.get("groupId") ?? "");
  const groupId = raw === "" ? null : z.uuid().safeParse(raw).data;
  if (!customerId.success || groupId === undefined) return { error: "Ungültige Auswahl." };
  const found = await withTenant(db, tenant.tenantId, async (tx) => {
    if (groupId && !(await getCustomerGroup(tx, groupId))) return false;
    return setCustomerGroup(tx, customerId.data, groupId);
  });
  if (!found) return { error: "Kunde oder Gruppe gibt es nicht mehr." };
  revalidatePath(`/kunden/${customerId.data}`);
  return {
    saved: groupId
      ? "Gespeichert – angemeldet im Shop gelten jetzt die Preise der Gruppe."
      : "Gespeichert – der Kunde zahlt wieder die normalen Preise.",
  };
}
