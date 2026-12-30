"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  forgetMediaAsset,
  getDesign,
  mediaUsage,
  setMediaAlt,
  updateProductImage,
  withTenant,
} from "@wawisys/db";
import { ImageError, removeImage, storeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { themeImageDir } from "@/lib/design";
import {
  isOwnMediaPath,
  KEEP_NEW_MS,
  listMedia,
  rememberUpload,
  type MediaFile,
} from "@/lib/media-library";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

/*
 * Medienbibliothek: hochladen, Alt-Text pflegen, aufräumen. Gelöscht werden nur Bilder, die
 * nirgends verwendet werden und älter als 24 Stunden sind – die Verwendung wird hier im Server neu
 * geprüft, nicht aus der Liste übernommen. Produktbilder löscht man beim Artikel.
 */

const PATH = "/medien";

/** Server-Aktionen nehmen höchstens 3 MB an (next.config.ts) */
const MAX_BYTES = 3 * 1024 * 1024;

export type UploadResult = { ok: true; name: string } | { ok: false; error: string };

/** Ein Bild in die Bibliothek laden – die Seite ruft das je Datei nacheinander auf */
export async function uploadMediaAction(form: FormData): Promise<UploadResult> {
  const { tenant } = await requirePermission("shop:design");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Bitte ein Bild wählen." };
  if (file.size > MAX_BYTES) return { ok: false, error: `„${file.name}“ ist größer als 3 MB.` };
  try {
    const image = await storeImage(
      STORAGE_ROOT,
      themeImageDir(tenant.tenantId),
      Buffer.from(await file.arrayBuffer()),
    );
    await rememberUpload(tenant.tenantId, image, file.name);
    revalidatePath(PATH);
    return { ok: true, name: file.name };
  } catch (error) {
    if (error instanceof ImageError)
      return { ok: false, error: `„${file.name}“: ${error.message}` };
    throw error;
  }
}

const altSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("medien"), basePath: z.string().max(200), alt: z.string() }),
  z.object({ kind: z.literal("artikel"), imageId: z.uuid(), alt: z.string() }),
]);

const cleanAlt = (alt: string) => alt.replace(/\s+/g, " ").trim().slice(0, 250);

/** Alt-Text: beschreibt das Bild für Screenreader und Suchmaschinen */
export async function saveAltAction(form: FormData): Promise<void> {
  const parsed = altSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`${PATH}?hinweis=fehler`);
  const back = String(form.get("back") ?? "");
  const query = back.startsWith("?") && back.length < 300 ? back : "";
  const sep = query ? "&" : "?";
  const input = parsed.data;
  if (input.kind === "medien") {
    const { tenant } = await requirePermission("shop:design");
    if (!isOwnMediaPath(tenant.tenantId, input.basePath)) redirect(`${PATH}?hinweis=fehler`);
    await withTenant(db, tenant.tenantId, (tx) =>
      setMediaAlt(tx, tenant.tenantId, input.basePath, cleanAlt(input.alt)),
    );
  } else {
    const { tenant } = await requirePermission("products:write");
    await withTenant(db, tenant.tenantId, (tx) =>
      updateProductImage(tx, input.imageId, { alt: cleanAlt(input.alt) }),
    );
  }
  revalidatePath(PATH);
  redirect(`${PATH}${query}${sep}hinweis=alt`);
}

/** Löschbar: eigene Bilder ohne Verwendung, die nicht gerade erst hochgeladen wurden */
async function deletable(tenantId: string, only?: string): Promise<MediaFile[]> {
  const files = (await listMedia(tenantId)).filter((f) => !only || f.basePath === only);
  const old = files.filter((f) => Date.now() - f.createdAt.getTime() >= KEEP_NEW_MS);
  if (old.length === 0) return [];
  const usage = await withTenant(db, tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return null;
    return mediaUsage(
      tx,
      design.shopId,
      old.map((f) => f.basePath),
    );
  });
  if (!usage) return [];
  return old.filter((f) => !usage.has(f.basePath));
}

async function remove(tenantId: string, files: MediaFile[]) {
  for (const file of files) {
    await removeImage(STORAGE_ROOT, file);
    await withTenant(db, tenantId, (tx) => forgetMediaAsset(tx, file.basePath));
  }
}

export async function deleteMediaAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = z.string().max(200).safeParse(form.get("basePath"));
  if (!parsed.success || !isOwnMediaPath(tenant.tenantId, parsed.data)) {
    redirect(`${PATH}?hinweis=fehler`);
  }
  const [file] = await deletable(tenant.tenantId, parsed.data);
  if (!file) redirect(`${PATH}?hinweis=verwendet`);
  await remove(tenant.tenantId, [file]);
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=geloescht`);
}

export async function deleteUnusedMediaAction(): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const files = await deletable(tenant.tenantId);
  await remove(tenant.tenantId, files);
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=aufgeraeumt&anzahl=${files.length}`);
}
