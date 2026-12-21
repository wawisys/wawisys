"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createJob, getImportSource, listJobs, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { ARCHIVE_IMPORT_JOB } from "@/lib/jobs/archive-import";
import { requirePermission } from "@/lib/session";

const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const schema = z.object({
  provider: z.enum(["weclapp", "plenty"]),
  von: date,
  bis: date,
});

/** Aufträge und Rechnungen eines Zeitraums als Archiv übernehmen (Hintergrund-Job, Phase I) */
export async function startArchiveJobAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePermission("import:run");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { provider, von, bis } = parsed.data;
  const back = `/einstellungen/umzug/${provider}`;
  if (von > bis) redirect(`${back}?archiv=zeitraum`);
  await withTenant(db, tenant.tenantId, async (tx) => {
    if (!(await getImportSource(tx, provider))) return;
    const [latest] = await listJobs(tx, ARCHIVE_IMPORT_JOB, 1);
    if (latest && (latest.status === "queued" || latest.status === "running")) return;
    await createJob(tx, tenant.tenantId, {
      type: ARCHIVE_IMPORT_JOB,
      payload: { provider, from: von, to: bis },
      status: "queued",
      userId: session.user.id,
    });
  });
  revalidatePath(back);
  revalidatePath("/bestellungen/archiv");
}
