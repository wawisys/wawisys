import { z } from "zod";
import {
  addProductImage,
  countProductImages,
  getProduct,
  MAX_IMAGES_PER_PRODUCT,
  withTenant,
} from "@wawisys/db";
import { ImageError, MAX_UPLOAD_BYTES, removeImage, storeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allowed, getTenantContext } from "@/lib/session";
import { productImageDir, STORAGE_ROOT } from "@/lib/storage";

/**
 * Ein Produktbild hochladen (multipart, Feld „file“). Ein Bild pro Anfrage – der Browser lädt
 * mehrere nacheinander und zeigt den Fortschritt. Umwandlung in AVIF/WebP dauert ein paar
 * Sekunden; ab Sprint B4 kann das in den Hintergrund-Job wandern.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Nur aus der eigenen App (Server-Actions prüfen das selbst, eigene Routen nicht)
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env.APP_URL).origin) {
    return Response.json({ error: "Nicht erlaubt." }, { status: 403 });
  }
  const context = await getTenantContext();
  if (!context) return Response.json({ error: "Nicht angemeldet." }, { status: 401 });
  if (!allowed(context, "products:write"))
    return Response.json({ error: "Keine Berechtigung." }, { status: 403 });
  const { tenant } = context;

  const productId = z.uuid().safeParse((await params).id);
  if (!productId.success)
    return Response.json({ error: "Artikel nicht gefunden." }, { status: 404 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    return Response.json({ error: "Das Bild ist größer als 10 MB." }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Keine Datei." }, { status: 400 });
  }

  const check = await withTenant(db, tenant.tenantId, async (tx) => ({
    exists: Boolean(await getProduct(tx, productId.data)),
    count: await countProductImages(tx, productId.data),
  }));
  if (!check.exists) return Response.json({ error: "Artikel nicht gefunden." }, { status: 404 });
  if (check.count >= MAX_IMAGES_PER_PRODUCT) {
    return Response.json(
      { error: `Höchstens ${MAX_IMAGES_PER_PRODUCT} Bilder pro Artikel.` },
      { status: 409 },
    );
  }

  let stored;
  try {
    stored = await storeImage(
      STORAGE_ROOT,
      productImageDir(tenant.tenantId, productId.data),
      Buffer.from(await file.arrayBuffer()),
    );
  } catch (error) {
    if (error instanceof ImageError)
      return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }

  try {
    const image = await withTenant(db, tenant.tenantId, (tx) =>
      addProductImage(tx, tenant.tenantId, { productId: productId.data, ...stored }),
    );
    return Response.json({ image }, { status: 201 });
  } catch (error) {
    await removeImage(STORAGE_ROOT, stored);
    throw error;
  }
}
