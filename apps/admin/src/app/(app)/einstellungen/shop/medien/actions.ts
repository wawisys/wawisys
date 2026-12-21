"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDesign, mediaUsage, withTenant } from "@wawisys/db";
import { removeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { isOwnMediaPath, KEEP_NEW_MS, listMedia, type MediaFile } from "@/lib/media-library";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

/*
 * Medienverwaltung: nur Bilder löschen, die nirgends verwendet werden und älter als 24 Stunden
 * sind. Die Verwendung wird hier im Server neu geprüft, nicht aus der Liste übernommen.
 */

const PATH = "/einstellungen/shop/medien";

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

export async function deleteMediaAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = z.string().max(200).safeParse(form.get("basePath"));
  if (!parsed.success || !isOwnMediaPath(tenant.tenantId, parsed.data)) {
    redirect(`${PATH}?hinweis=fehler`);
  }
  const [file] = await deletable(tenant.tenantId, parsed.data);
  if (!file) redirect(`${PATH}?hinweis=verwendet`);
  await removeImage(STORAGE_ROOT, file);
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=geloescht`);
}

export async function deleteUnusedMediaAction(): Promise<void> {
  const { tenant } = await requirePermission("shop:design");
  const files = await deletable(tenant.tenantId);
  for (const file of files) await removeImage(STORAGE_ROOT, file);
  revalidatePath(PATH);
  redirect(`${PATH}?hinweis=aufgeraeumt&anzahl=${files.length}`);
}
