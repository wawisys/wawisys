import path from "node:path";
import { z } from "zod";
import { addProductFile, atBerlinDay, MAX_DOWNLOAD_BYTES, withTenant } from "@wawisys/db";
import { FileTooLargeError, removeFile, storeFile } from "@wawisys/media";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";

/*
 * Datei zum Herunterladen hochladen (S8 Schritt 3): PUT mit der Datei als Körper, Name und Datum
 * in Kopfzeilen. Kein Formular und keine Server-Action – bis 200 MB werden direkt auf die Platte
 * gestreamt statt im Speicher gesammelt.
 */

const meta = z.object({
  name: z.string().trim().min(1, "Bitte gib einen Namen an.").max(120, "Höchstens 120 Zeichen."),
  fileName: z.string().trim().min(1).max(200),
  released: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
});

const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Mitternacht in Berlin – eine Ausgabe gilt ab ihrem Tag */
const MIDNIGHT = new Date("2000-01-01T00:00:00+01:00");

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requirePermission("products:write");
  // Nur aus dem Admin selbst (Cookies reisen sonst bei fremden Seiten mit)
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin)
    return fail("Nicht erlaubt.", 403);
  const productId = z.uuid().safeParse((await params).id);
  if (!productId.success) return fail("Artikel nicht gefunden.", 404);
  const decode = (name: string) => {
    try {
      return decodeURIComponent(request.headers.get(name) ?? "");
    } catch {
      return "";
    }
  };
  const parsed = meta.safeParse({
    name: decode("x-name"),
    fileName: path.basename(decode("x-file-name")),
    released: decode("x-released"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const releasedAt = parsed.data.released ? atBerlinDay(parsed.data.released, MIDNIGHT) : null;
  if (parsed.data.released && !releasedAt) return fail("Bitte ein gültiges Datum wählen.");
  const length = Number(request.headers.get("content-length"));
  if (!request.body || length === 0) return fail("Bitte eine Datei wählen.");
  if (length > MAX_DOWNLOAD_BYTES) return fail("Die Datei darf höchstens 200 MB groß sein.", 413);

  let stored: { path: string; size: number };
  try {
    stored = await storeFile(
      STORAGE_ROOT,
      path.posix.join(tenantDir(tenant.tenantId), "downloads"),
      request.body,
      MAX_DOWNLOAD_BYTES,
    );
  } catch (error) {
    if (error instanceof FileTooLargeError)
      return fail("Die Datei darf höchstens 200 MB groß sein.", 413);
    throw error;
  }
  if (stored.size === 0) {
    await removeFile(STORAGE_ROOT, stored.path);
    return fail("Die Datei ist leer.");
  }
  try {
    // Fremder oder gelöschter Artikel: Fremdschlüssel (RLS) lässt das Einfügen scheitern
    const file = await withTenant(db, tenant.tenantId, (tx) =>
      addProductFile(tx, tenant.tenantId, {
        productId: productId.data,
        name: parsed.data.name,
        fileName: parsed.data.fileName,
        path: stored.path,
        size: stored.size,
        mime: request.headers.get("content-type")?.slice(0, 100) || "application/octet-stream",
        releasedAt,
      }),
    );
    return Response.json({ id: file.id });
  } catch (error) {
    await removeFile(STORAGE_ROOT, stored.path);
    console.error(
      "[dateien] Speichern fehlgeschlagen:",
      error instanceof Error ? error.message : error,
    );
    return fail("Die Datei konnte nicht gespeichert werden.", 500);
  }
}
