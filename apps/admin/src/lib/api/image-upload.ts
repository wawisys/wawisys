import { ImageError, MAX_UPLOAD_BYTES, storeImage, type ProcessedImage } from "@wawisys/media";
import { productImageDir, STORAGE_ROOT } from "@/lib/storage";
import { apiError } from "./context";

/** multipart-Anfrage mit Pflichtfeld „file“ lesen; Response = Fehler */
export async function readImageForm(
  request: Request,
): Promise<{ file: File; form: FormData } | Response> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024)
    return apiError(413, "too_large", "Das Bild ist größer als 10 MB.");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !(file instanceof File) || file.size === 0)
    return apiError(422, "invalid", "Feld „file“ fehlt.");
  return { file, form };
}

/** Umwandeln in AVIF/WebP und ablegen; Response = kein brauchbares Bild */
export async function storeUpload(
  tenantId: string,
  productId: string,
  file: File,
): Promise<ProcessedImage | Response> {
  try {
    return await storeImage(
      STORAGE_ROOT,
      productImageDir(tenantId, productId),
      Buffer.from(await file.arrayBuffer()),
    );
  } catch (error) {
    if (error instanceof ImageError) return apiError(422, "invalid", error.message);
    throw error;
  }
}
