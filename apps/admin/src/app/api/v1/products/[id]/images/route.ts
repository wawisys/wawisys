import { z } from "zod";
import {
  addProductImage,
  countProductImages,
  getProduct,
  MAX_IMAGES_PER_PRODUCT,
  updateProductImage,
  withTenant,
} from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { apiError, apiJson, authenticate } from "@/lib/api/context";
import { readImageForm, storeUpload } from "@/lib/api/image-upload";
import { loadProductJson } from "@/lib/api/products";
import { db } from "@/lib/db";
import { STORAGE_ROOT } from "@/lib/storage";

/**
 * POST /api/v1/products/{id}/images – multipart: file (Pflicht), alt, variant_sku.
 * Bild wird wie im Admin in AVIF/WebP umgewandelt und hinten angehängt.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Artikel nicht gefunden.");
  const upload = await readImageForm(request);
  if (upload instanceof Response) return upload;
  const alt = String(upload.form.get("alt") ?? "").slice(0, 200);
  const variantSku = String(upload.form.get("variant_sku") ?? "").trim();

  const check = await withTenant(db, ctx.tenantId, async (tx) => {
    const product = await getProduct(tx, id.data);
    if (!product) return null;
    const variant = variantSku ? product.variants.find((v) => v.sku === variantSku) : undefined;
    return {
      count: await countProductImages(tx, id.data),
      variantId: variant?.id ?? null,
      variantMissing: Boolean(variantSku && !variant),
    };
  });
  if (!check) return apiError(404, "not_found", "Artikel nicht gefunden.");
  if (check.variantMissing)
    return apiError(422, "invalid", `Variante „${variantSku}“ gehört nicht zu diesem Artikel.`);
  if (check.count >= MAX_IMAGES_PER_PRODUCT)
    return apiError(409, "conflict", `Höchstens ${MAX_IMAGES_PER_PRODUCT} Bilder pro Artikel.`);

  const stored = await storeUpload(ctx.tenantId, id.data, upload.file);
  if (stored instanceof Response) return stored;
  try {
    const product = await withTenant(db, ctx.tenantId, async (tx) => {
      const image = await addProductImage(tx, ctx.tenantId, { productId: id.data, ...stored });
      if (alt || check.variantId)
        await updateProductImage(tx, image.id, { alt, variantId: check.variantId });
      return loadProductJson(tx, id.data);
    });
    return apiJson({ data: product }, 201);
  } catch (error) {
    await removeImage(STORAGE_ROOT, stored);
    throw error;
  }
}
