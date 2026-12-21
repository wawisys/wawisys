import { z } from "zod";
import { deleteProduct, listProductImages, SetError, withTenant } from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { apiError, apiJson, authenticate } from "@/lib/api/context";
import { loadProductJson } from "@/lib/api/products";
import { db } from "@/lib/db";
import { STORAGE_ROOT } from "@/lib/storage";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/products/{id} */
export async function GET(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:read");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Artikel nicht gefunden.");
  const product = await withTenant(db, ctx.tenantId, (tx) => loadProductJson(tx, id.data));
  return product
    ? apiJson({ data: product })
    : apiError(404, "not_found", "Artikel nicht gefunden.");
}

/** DELETE /api/v1/products/{id} – mit allen Varianten, Bildern und dem Lagerjournal */
export async function DELETE(request: Request, { params }: Params) {
  const ctx = await authenticate(request, "products:write");
  if (ctx instanceof Response) return ctx;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return apiError(404, "not_found", "Artikel nicht gefunden.");
  let images: Awaited<ReturnType<typeof listProductImages>> | null;
  try {
    images = await withTenant(db, ctx.tenantId, async (tx) => {
      const product = await loadProductJson(tx, id.data);
      if (!product) return null;
      const list = await listProductImages(tx, id.data);
      await deleteProduct(tx, id.data);
      return list;
    });
  } catch (error) {
    if (error instanceof SetError) return apiError(409, "in_set", error.message);
    throw error;
  }
  if (!images) return apiError(404, "not_found", "Artikel nicht gefunden.");
  await Promise.all(images.map((i) => removeImage(STORAGE_ROOT, i)));
  return new Response(null, { status: 204 });
}
