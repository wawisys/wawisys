"use server";

import { revalidatePath } from "next/cache";
import { createJob, listJobs, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { CONTENT_IMPORT_JOB } from "@/lib/jobs/content-import";
import { requirePermission } from "@/lib/session";
import { normalizeSiteUrl } from "@/lib/site-design-fetch";

/* Umzug von Seiten und Blog (U3b): Probelauf oder Übernehmen als Hintergrund-Job */

export interface ContentImportState {
  error?: string;
}

export async function startContentImportAction(
  _prev: ContentImportState,
  form: FormData,
): Promise<ContentImportState> {
  const { tenant, session } = await requirePermission("import:run");
  const url = normalizeSiteUrl(String(form.get("url") ?? ""));
  if (!url)
    return {
      error: "Bitte die Adresse deines bisherigen Shops angeben, z. B. https://mein-shop.de",
    };
  const mode = form.get("mode") === "import" ? "import" : "dryrun";
  const busy = await withTenant(db, tenant.tenantId, async (tx) => {
    const [latest] = await listJobs(tx, CONTENT_IMPORT_JOB, 1);
    if (latest && (latest.status === "queued" || latest.status === "running")) return true;
    await createJob(tx, tenant.tenantId, {
      type: CONTENT_IMPORT_JOB,
      payload: { url: `${url.origin}/`, mode },
      status: "queued",
      userId: session.user.id,
    });
    return false;
  });
  if (busy) return { error: "Es läuft schon ein Umzug der Inhalte – bitte kurz warten." };
  revalidatePath("/einstellungen/umzug");
  revalidatePath("/einstellungen/umzug/assistent");
  return {};
}
