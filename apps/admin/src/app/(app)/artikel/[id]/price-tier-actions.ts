"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CustomerGroupError,
  formatPrice,
  getCustomerGroup,
  getProduct,
  grossPrice,
  parsePrice,
  removeFixedTier,
  removePriceTier,
  setFixedTier,
  setPriceTier,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/*
 * Staffelpreise (Sprint C14, C16): Stufen je Artikel in Prozent oder je Variante als fester Preis,
 * für alle oder eine Kundengruppe.
 */

export interface TierState {
  error?: string;
  saved?: string;
}

const whole = (message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, message)
    .transform(Number);

const tierSchema = z.object({
  productId: z.uuid("Artikel nicht gefunden."),
  groupId: z.union([z.literal(""), z.uuid("Ungültige Gruppe.")]),
  minQuantity: whole("Bitte gib die Menge als ganze Zahl an."),
  percent: whole("Bitte gib den Rabatt als ganze Zahl in Prozent an."),
});

export async function setPriceTierAction(_prev: TierState, form: FormData): Promise<TierState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = tierSchema.safeParse({
    productId: form.get("productId"),
    groupId: form.get("groupId") ?? "",
    minQuantity: form.get("minQuantity") ?? "",
    percent: form.get("percent") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { productId, groupId, minQuantity, percent } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      setPriceTier(tx, tenant.tenantId, productId, {
        groupId: groupId || null,
        minQuantity,
        percent,
      }),
    );
  } catch (error) {
    if (error instanceof CustomerGroupError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${productId}`);
  return { saved: `Ab ${minQuantity} Stück ${percent} % gespeichert.` };
}

const fixedSchema = tierSchema.omit({ percent: true }).extend({
  variantId: z.uuid("Bitte wähle eine Variante."),
  price: z.string().trim().min(1, "Bitte gib den Preis je Stück an."),
});

/** Fester Preis je Variante; bei Gruppen mit Nettopreisen netto eingegeben, brutto gespeichert */
export async function setFixedTierAction(_prev: TierState, form: FormData): Promise<TierState> {
  const { tenant } = await requirePermission("products:write");
  const parsed = fixedSchema.safeParse({
    productId: form.get("productId"),
    groupId: form.get("groupId") ?? "",
    minQuantity: form.get("minQuantity") ?? "",
    variantId: form.get("variantId") ?? "",
    price: form.get("price") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { productId, groupId, minQuantity, variantId, price } = parsed.data;
  const cents = parsePrice(price);
  if (cents === null) return { error: "Bitte gib den Preis wie 8,50 ein." };
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      const variant = (await getProduct(tx, productId))?.variants.find((v) => v.id === variantId);
      if (!variant) throw new CustomerGroupError("Variante nicht gefunden.");
      const group = groupId ? await getCustomerGroup(tx, groupId) : null;
      await setFixedTier(tx, tenant.tenantId, {
        variantId,
        groupId: groupId || null,
        minQuantity,
        priceGross: group?.showNet ? grossPrice(cents, variant.taxRate) : cents,
      });
    });
  } catch (error) {
    if (error instanceof CustomerGroupError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/artikel/${productId}`);
  return { saved: `Ab ${minQuantity} Stück ${formatPrice(cents)} je Stück gespeichert.` };
}

export async function removeFixedTierAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const productId = z.uuid().safeParse(form.get("productId"));
  const id = z.uuid().safeParse(form.get("id"));
  if (!productId.success || !id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => removeFixedTier(tx, productId.data, id.data));
  revalidatePath(`/artikel/${productId.data}`);
}

export async function removePriceTierAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const productId = z.uuid().safeParse(form.get("productId"));
  const id = z.uuid().safeParse(form.get("id"));
  if (!productId.success || !id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => removePriceTier(tx, productId.data, id.data));
  revalidatePath(`/artikel/${productId.data}`);
}
