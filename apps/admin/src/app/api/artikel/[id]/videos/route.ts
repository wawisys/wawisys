import { z } from "zod";
import {
  addProductVideo,
  countProductVideos,
  getProduct,
  MAX_VIDEO_BYTES,
  MAX_VIDEOS_PER_PRODUCT,
  withTenant,
} from "@wawisys/db";
import { FileTooLargeError, removeFile, storeFile } from "@wawisys/media";
import { renameWithExt, sniffVideo } from "@wawisys/media/video";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { allowed, getTenantContext } from "@/lib/session";
import { productImageDir, STORAGE_ROOT } from "@/lib/storage";

/**
 * Eigenes Video für die Artikelgalerie hochladen (Sprint Q10): PUT mit der Datei als Körper, wie
 * die Downloads (S8) direkt auf die Platte gestreamt. Nur MP4 oder WebM (an den ersten Bytes
 * erkannt, nicht an der Endung), höchstens 50 MB.
 */

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const TOO_LARGE = "Das Video darf höchstens 50 MB groß sein.";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Nur aus dem Admin selbst (Cookies reisen sonst bei fremden Seiten mit)
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin)
    return fail("Nicht erlaubt.", 403);
  const context = await getTenantContext();
  if (!context) return fail("Nicht angemeldet.", 401);
  if (!allowed(context, "products:write")) return fail("Keine Berechtigung.", 403);
  const { tenant } = context;
  const productId = z.uuid().safeParse((await params).id);
  if (!productId.success) return fail("Artikel nicht gefunden.", 404);
  const length = Number(request.headers.get("content-length"));
  if (!request.body || length === 0) return fail("Bitte ein Video wählen.");
  if (length > MAX_VIDEO_BYTES) return fail(TOO_LARGE, 413);

  const check = await withTenant(db, tenant.tenantId, async (tx) => ({
    exists: Boolean(await getProduct(tx, productId.data)),
    count: await countProductVideos(tx, productId.data),
  }));
  if (!check.exists) return fail("Artikel nicht gefunden.", 404);
  if (check.count >= MAX_VIDEOS_PER_PRODUCT)
    return fail(`Höchstens ${MAX_VIDEOS_PER_PRODUCT} Videos pro Artikel.`, 409);

  let stored: { path: string; size: number };
  try {
    stored = await storeFile(
      STORAGE_ROOT,
      productImageDir(tenant.tenantId, productId.data),
      request.body,
      MAX_VIDEO_BYTES,
    );
  } catch (error) {
    if (error instanceof FileTooLargeError) return fail(TOO_LARGE, 413);
    throw error;
  }
  const ext = stored.size > 0 ? await sniffVideo(STORAGE_ROOT, stored.path) : null;
  if (!ext) {
    await removeFile(STORAGE_ROOT, stored.path);
    return fail("Bitte ein Video im Format MP4 oder WebM wählen.", 422);
  }
  const path = await renameWithExt(STORAGE_ROOT, stored.path, ext);
  try {
    const video = await withTenant(db, tenant.tenantId, (tx) =>
      addProductVideo(tx, tenant.tenantId, {
        productId: productId.data,
        kind: "file",
        path,
        size: stored.size,
      }),
    );
    return Response.json({ video }, { status: 201 });
  } catch (error) {
    await removeFile(STORAGE_ROOT, path);
    throw error;
  }
}
