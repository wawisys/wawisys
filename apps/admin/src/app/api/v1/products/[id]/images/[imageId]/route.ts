import { z } from "zod";
import {
  deleteProductImage,
  listProductImages,
  replaceProductImage,
  updateProductImage,
  withTenant,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { apiError, apiJson, authenticate } from "@/lib/api/context";
import { readImageForm, storeUpload } from "@/lib/api/image-upload";
import { loadProductJson } from "@/lib/api/products";
import { db } from "@/lib/db";
import { STORAGE_ROOT } from "@/lib/storage";

type Params = { params: Promise<{ id: string; imageId: string }> };

const paramsSchema = z.object({ id: z.uuid(), imageId: z.uuid() });
const notFound = () => apiError(404, "not_found", "Bild nicht gefunden.");

/**
 * PUT /api/v1/products/{id}/images/{image_id} – multipart: file (Pflicht), alt.
 * Tauscht die Datei; Platz, Variante und (ohne Angabe) der Alt-Text bleiben. Die alten Dateien
 * verschwinden erst, wenn die neuen in der Datenbank stehen.
 */
export async function PUT(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const ids = paramsSchema.safeParse(await params);
  if (!ids.success) return notFound();
  const { id, imageId } = ids.data;
  const upload = await readImageForm(request);
  if (upload instanceof Response) return upload;
  const alt = upload.form.get("alt");

  const exists = await withTenant(db, ctx.tenantId, async (tx) =>
    (await listProductImages(tx, id)).some((i) => i.id === imageId),
  );
  if (!exists) return notFound();

  const stored = await storeUpload(ctx.tenantId, id, upload.file);
  if (stored instanceof Response) return stored;
  let result;
  try {
    result = await withTenant(db, ctx.tenantId, async (tx) => {
      const old = await replaceProductImage(tx, id, imageId, stored);
      if (!old) return null;
      if (typeof alt === "string")
        await updateProductImage(tx, imageId, { alt: alt.trim().slice(0, 200) });
      return { old, product: await loadProductJson(tx, id) };
    });
  } catch (error) {
    await removeImage(STORAGE_ROOT, stored);
    throw error;
  }
  // Inzwischen gelöscht: neue Dateien wieder wegräumen
  if (!result) {
    await removeImage(STORAGE_ROOT, stored);
    return notFound();
  }
  await removeImage(STORAGE_ROOT, result.old);
  return apiJson({ data: result.product });
}

/** DELETE /api/v1/products/{id}/images/{image_id} */
export async function DELETE(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const ids = paramsSchema.safeParse(await params);
  if (!ids.success) return notFound();
  const { id, imageId } = ids.data;
  const removed = await withTenant(db, ctx.tenantId, async (tx) =>
    (await listProductImages(tx, id)).some((i) => i.id === imageId)
      ? deleteProductImage(tx, imageId)
      : null,
  );
  if (!removed) return notFound();
  await removeImage(STORAGE_ROOT, removed);
  return new Response(null, { status: 204 });
}
