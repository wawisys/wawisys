"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  deleteProduct,
  deleteProductImage,
  findTakenSkus,
  listProductImages,
  reorderProductImages,
  saveProduct,
  schema,
  setProductActive,
  updateProductImage,
  withTenant,
  LimitError,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { isUniqueViolation } from "@/lib/signup";
import { STORAGE_ROOT } from "@/lib/storage";
import { parseProductPayload, type FieldErrors } from "./schema";

export interface ProductFormState {
  errors?: FieldErrors;
  error?: string;
}

/** Ist der aktive Tenant Kleinunternehmer? Dann gilt für alle Varianten 0 % USt. */
async function isSmallBusiness(tenantId: string): Promise<boolean> {
  const [row] = await withTenant(db, tenantId, (tx) =>
    tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants),
  );
  return row?.taxMode === "small_business";
}

export async function saveProductAction(
  _prev: ProductFormState,
  form: FormData,
): Promise<ProductFormState> {
  const { tenant } = await requirePermission("products:write");
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    return { error: "Das Formular konnte nicht gelesen werden. Bitte neu laden." };
  }
  const result = parseProductPayload(raw, {
    smallBusiness: await isSmallBusiness(tenant.tenantId),
  });
  if (!result.ok) return { errors: result.errors, error: "Bitte die markierten Felder prüfen." };
  const input = result.data;

  let productId: string;
  try {
    productId = await withTenant(db, tenant.tenantId, async (tx) => {
      const taken = await findTakenSkus(
        tx,
        input.variants.map((v) => v.sku),
        input.id,
      );
      if (taken.length > 0) throw new SkuTakenError(taken);
      return saveProduct(tx, tenant.tenantId, input);
    });
  } catch (error) {
    if (error instanceof SkuTakenError) {
      const errors: FieldErrors = {};
      input.variants.forEach((v, i) => {
        if (error.skus.includes(v.sku))
          errors[`variants.${i}.sku`] = "SKU ist schon bei einem anderen Artikel vergeben.";
      });
      return { errors, error: "Bitte die markierten Felder prüfen." };
    }
    if (isUniqueViolation(error)) return { error: "Eine SKU ist schon vergeben." };
    if (error instanceof LimitError) return { error: error.message };
    if (error instanceof Error && error.message === "Artikel nicht gefunden") {
      return { error: "Diesen Artikel gibt es nicht mehr." };
    }
    throw error;
  }
  revalidatePath("/artikel");
  revalidatePath(`/artikel/${productId}`);
  // Neu laden statt Zustand zurückgeben: neue Varianten brauchen ihre IDs im Formular
  redirect(`/artikel/${productId}?${input.id ? "gespeichert" : "neu"}=1`);
}

class SkuTakenError extends Error {
  constructor(readonly skus: string[]) {
    super("SKU vergeben");
  }
}

const idSchema = z.uuid();

export async function toggleProductActiveAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  const active = form.get("active") === "true";
  await withTenant(db, tenant.tenantId, (tx) => setProductActive(tx, id.data, active));
  revalidatePath("/artikel");
  revalidatePath(`/artikel/${id.data}`);
}

export async function deleteProductAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  const images = await withTenant(db, tenant.tenantId, async (tx) => {
    const list = await listProductImages(tx, id.data);
    await deleteProduct(tx, id.data);
    return list;
  });
  // Dateien erst nach erfolgreichem Löschen in der DB entfernen
  await Promise.all(images.map((image) => removeImage(STORAGE_ROOT, image)));
  revalidatePath("/artikel");
  redirect("/artikel");
}

// ---------------------------------------------------------------- Bilder

const imageUpdateSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  alt: z.string().trim().max(200),
  variantId: z.union([z.literal(""), z.uuid()]).transform((v) => (v === "" ? null : v)),
});

/** Alt-Text und Variante eines Bildes. Gibt false zurück, wenn die Eingabe ungültig war. */
export async function updateImageAction(
  input: z.input<typeof imageUpdateSchema>,
): Promise<boolean> {
  const { tenant } = await requirePermission("products:write");
  const parsed = imageUpdateSchema.safeParse(input);
  if (!parsed.success) return false;
  const { id, productId, alt, variantId } = parsed.data;
  try {
    await withTenant(db, tenant.tenantId, (tx) => updateProductImage(tx, id, { alt, variantId }));
  } catch {
    // z. B. Variante inzwischen gelöscht oder fremd (Fremdschlüssel)
    return false;
  }
  revalidatePath(`/artikel/${productId}`);
  return true;
}

export async function reorderImagesAction(productId: string, ids: string[]): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), ids: z.array(z.uuid()).max(50) })
    .safeParse({ productId, ids });
  if (!parsed.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    reorderProductImages(tx, parsed.data.productId, parsed.data.ids),
  );
  revalidatePath(`/artikel/${parsed.data.productId}`);
}

export async function deleteImageAction(productId: string, id: string): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z.object({ productId: z.uuid(), id: z.uuid() }).safeParse({ productId, id });
  if (!parsed.success) return;
  const removed = await withTenant(db, tenant.tenantId, (tx) =>
    deleteProductImage(tx, parsed.data.id),
  );
  if (removed) await removeImage(STORAGE_ROOT, removed);
  revalidatePath(`/artikel/${parsed.data.productId}`);
}
