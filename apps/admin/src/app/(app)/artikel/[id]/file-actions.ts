"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deleteProductFile, withTenant } from "@wawisys/db";
import { removeFile } from "@wawisys/media";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";

/* Dateien zum Herunterladen (S8 Schritt 3): entfernen. Hochladen läuft über ./dateien (PUT). */

export async function deleteFileAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("fileId"));
  const productId = z.uuid().safeParse(form.get("productId"));
  if (!id.success || !productId.success) return;
  const stored = await withTenant(db, tenant.tenantId, (tx) => deleteProductFile(tx, id.data));
  if (stored) await removeFile(STORAGE_ROOT, stored);
  revalidatePath(`/artikel/${productId.data}`);
}
