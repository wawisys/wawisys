"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  addProductVideo,
  countProductVideos,
  deleteProduct,
  deleteProductImage,
  deleteProductVideo,
  findTakenSkus,
  getProduct,
  listProductImages,
  listProductVideos,
  MAX_VIDEOS_PER_PRODUCT,
  parseVideoLink,
  PROMOTION_MAX_SELECTION,
  reorderProductMedia,
  updateProductVideo,
  saveProduct,
  schema,
  setProductActive,
  setProductsActive,
  updateProductImage,
  withTenant,
  LimitError,
  SetError,
  SlugTakenError,
} from "@wawisys/db";
import { removeFile, removeImage } from "@wawisys/media";
import type { BulkState } from "@/components/bulk-bar";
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
      return saveProduct(tx, tenant.tenantId, { ...input, slugExact: true });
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
    if (error instanceof SlugTakenError)
      return { errors: { slug: error.message }, error: "Bitte die markierten Felder prüfen." };
    if (isUniqueViolation(error)) return { error: "Eine SKU ist schon vergeben." };
    if (error instanceof LimitError) return { error: error.message };
    if (error instanceof SetError) return { error: error.message };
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
  let images: Awaited<ReturnType<typeof listProductImages>>;
  let videoFiles: string[];
  try {
    ({ images, videoFiles } = await withTenant(db, tenant.tenantId, async (tx) => {
      const list = await listProductImages(tx, id.data);
      const videos = await listProductVideos(tx, id.data);
      await deleteProduct(tx, id.data);
      return { images: list, videoFiles: videos.flatMap((v) => (v.path ? [v.path] : [])) };
    }));
  } catch (error) {
    // Steckt in einem Set (J): die Seite erklärt es
    if (error instanceof SetError) redirect(`/artikel/${id.data}?loeschen=set`);
    throw error;
  }
  // Dateien erst nach erfolgreichem Löschen in der DB entfernen
  await Promise.all([
    ...images.map((image) => removeImage(STORAGE_ROOT, image)),
    ...videoFiles.map((file) => removeFile(STORAGE_ROOT, file)),
  ]);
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

/** Reihenfolge der Galerie – Bilder und Videos gemischt (Q10); das Titelbild bleibt ein Bild. */
export async function reorderMediaAction(productId: string, ids: string[]): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), ids: z.array(z.uuid()).max(50) })
    .safeParse({ productId, ids });
  if (!parsed.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    reorderProductMedia(tx, parsed.data.productId, parsed.data.ids),
  );
  revalidatePath(`/artikel/${parsed.data.productId}`);
}

// ---------------------------------------------------------------- Videos (Sprint Q10)

const videoLinkSchema = z.object({
  productId: z.uuid(),
  link: z
    .string()
    .trim()
    .min(1, "Bitte einen YouTube- oder Vimeo-Link eintragen.")
    .max(500, "Der Link ist zu lang."),
});

/** YouTube- oder Vimeo-Link an die Galerie hängen. Gibt eine Fehlermeldung zurück oder null. */
export async function addVideoLinkAction(productId: string, link: string): Promise<string | null> {
  const { tenant } = await requirePermission("products:write");
  const parsed = videoLinkSchema.safeParse({ productId, link });
  if (!parsed.success) return parsed.error.issues[0]!.message;
  const video = parseVideoLink(parsed.data.link);
  if (!video) return "Das ist kein Link zu einem YouTube- oder Vimeo-Video.";
  const error = await withTenant(db, tenant.tenantId, async (tx) => {
    if (!(await getProduct(tx, parsed.data.productId))) return "Artikel nicht gefunden.";
    if ((await countProductVideos(tx, parsed.data.productId)) >= MAX_VIDEOS_PER_PRODUCT)
      return `Höchstens ${MAX_VIDEOS_PER_PRODUCT} Videos pro Artikel.`;
    await addProductVideo(tx, tenant.tenantId, {
      productId: parsed.data.productId,
      kind: video.kind,
      externalId: video.id,
    });
    return null;
  });
  revalidatePath(`/artikel/${parsed.data.productId}`);
  return error;
}

/** Beschreibung eines Videos (für Screenreader und Suchmaschinen) */
export async function updateVideoAction(
  productId: string,
  id: string,
  title: string,
): Promise<boolean> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z
    .object({ productId: z.uuid(), id: z.uuid(), title: z.string().trim().max(200) })
    .safeParse({ productId, id, title });
  if (!parsed.success) return false;
  const ok = await withTenant(db, tenant.tenantId, (tx) =>
    updateProductVideo(tx, parsed.data.productId, parsed.data.id, { title: parsed.data.title }),
  );
  revalidatePath(`/artikel/${parsed.data.productId}`);
  return ok;
}

export async function deleteVideoAction(productId: string, id: string): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const parsed = z.object({ productId: z.uuid(), id: z.uuid() }).safeParse({ productId, id });
  if (!parsed.success) return;
  const removed = await withTenant(db, tenant.tenantId, (tx) =>
    deleteProductVideo(tx, parsed.data.productId, parsed.data.id),
  );
  if (removed?.path) await removeFile(STORAGE_ROOT, removed.path);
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

const bulkProductSchema = z.object({
  intent: z.enum(
    ["activate", "deactivate", "activate-all", "deactivate-all"],
    "Unbekannte Aktion.",
  ),
  ids: z.array(z.uuid()).max(1000, "Höchstens 1000 auf einmal."),
  q: z.string().trim().max(200).optional(),
  status: z.enum(["", "aktiv", "inaktiv"]).optional(),
  kategorie: z.union([z.literal(""), z.literal("none"), z.uuid()]).optional(),
});

/** Angekreuzte Artikel in eine Rabattaktion (Sprint M20): weiter zum Formular unter „Rabattaktionen“ */
export async function promoteProductsAction(_prev: BulkState, form: FormData): Promise<BulkState> {
  await requirePermission("automations:write");
  const ids = z
    .array(z.uuid())
    .min(1, "Bitte zuerst Artikel auswählen.")
    .max(
      PROMOTION_MAX_SELECTION,
      `Höchstens ${PROMOTION_MAX_SELECTION} Artikel auf einmal – für mehr eine Kategorie oder Marke wählen.`,
    )
    .safeParse(form.getAll("id"));
  if (!ids.success) return { error: ids.error.issues[0]!.message };
  redirect(`/kunden/rabattcodes/aktionen/neu?auswahl=${ids.data.join(",")}#aktion`);
}

/**
 * Viele Artikel auf einmal aktiv oder inaktiv: die ausgewählten oder – mit „-all“ – alle Treffer
 * des Filters, der gerade in der Liste gilt (auch über die 1000 angezeigten hinaus).
 */
export async function bulkProductsAction(prev: BulkState, form: FormData): Promise<BulkState> {
  if (form.get("intent") === "sale") return promoteProductsAction(prev, form);
  const { tenant } = await requirePermission("products:write");
  const parsed = bulkProductSchema.safeParse({
    intent: form.get("intent"),
    ids: form.getAll("id"),
    q: form.get("q") ?? undefined,
    status: form.get("status") ?? undefined,
    kategorie: form.get("kategorie") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { intent, ids, q, status, kategorie } = parsed.data;
  const all = intent.endsWith("-all");
  if (!all && ids.length === 0) return { error: "Bitte zuerst Artikel auswählen." };
  const active = intent.startsWith("activate");
  const changed = await withTenant(db, tenant.tenantId, (tx) =>
    setProductsActive(
      tx,
      all
        ? {
            filter: {
              q: q || undefined,
              status: status === "aktiv" ? "active" : status === "inaktiv" ? "inactive" : undefined,
              categoryId: kategorie || undefined,
            },
          }
        : { ids },
      active,
    ),
  );
  revalidatePath("/artikel");
  return {
    notice: active
      ? `${changed} Artikel aktiviert – im Shop sichtbar.`
      : `${changed} Artikel deaktiviert – im Shop ausgeblendet.`,
  };
}
