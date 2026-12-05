"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createJob,
  getImportSource,
  listJobs,
  resetMigrationPlan,
  saveMigrationPlan,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { isProvider } from "@/lib/importers";
import { CONTENT_IMPORT_JOB } from "@/lib/jobs/content-import";
import { SHOP_IMPORT_JOB } from "@/lib/jobs/shop-import";
import { requirePermission } from "@/lib/session";
import { normalizeSiteUrl } from "@/lib/site-design-fetch";
import type { UmzugStepKey } from "@/lib/umzug-steps";

/* Umzugs-Assistent (U4): Entscheidungen speichern; Läufe starten die Bausteine des Umzugs. */

const PATH = "/einstellungen/umzug/assistent";
function go(step: UmzugStepKey): never {
  redirect(`${PATH}?schritt=${step}`);
}

export async function chooseProviderAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  const provider = String(form.get("provider") ?? "");
  if (!isProvider(provider)) go("system");
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMigrationPlan(tx, tenant.tenantId, { provider }),
  );
  revalidatePath("/einstellungen/umzug");
  go("connect");
}

const designSchema = z.enum(["own", "template"]);

export async function chooseDesignAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  const parsed = designSchema.safeParse(form.get("choice"));
  if (!parsed.success) go("design");
  const designChoice = parsed.data;
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMigrationPlan(tx, tenant.tenantId, { designChoice }),
  );
  revalidatePath(PATH);
  // Vorlage: fertig, weiter zum Import; eigenes Design: hier übernehmen
  go(designChoice === "template" ? "import" : "design");
}

export async function skipContentAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  const contentSkipped = form.get("skip") === "on";
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMigrationPlan(tx, tenant.tenantId, { contentSkipped }),
  );
  revalidatePath(PATH);
}

export async function confirmPreviewAction(): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  await withTenant(db, tenant.tenantId, (tx) =>
    saveMigrationPlan(tx, tenant.tenantId, { previewConfirmedAt: new Date() }),
  );
  revalidatePath(PATH);
  go("sync");
}

/** Abgleich am Umzugstag: Artikel und (wenn gewählt) Seiten und Blog erneut übernehmen */
export async function syncAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePermission("import:run");
  const provider = String(form.get("provider") ?? "");
  if (!isProvider(provider)) go("sync");
  const site = form.get("url") ? normalizeSiteUrl(String(form.get("url"))) : null;
  await withTenant(db, tenant.tenantId, async (tx) => {
    if (!(await getImportSource(tx, provider))) return;
    const busy = (type: string) =>
      listJobs(tx, type, 1).then(
        ([latest]) => latest?.status === "queued" || latest?.status === "running",
      );
    if (!(await busy(SHOP_IMPORT_JOB))) {
      await createJob(tx, tenant.tenantId, {
        type: SHOP_IMPORT_JOB,
        payload: { provider, mode: "import" },
        status: "queued",
        userId: session.user.id,
      });
    }
    if (site && !(await busy(CONTENT_IMPORT_JOB))) {
      await createJob(tx, tenant.tenantId, {
        type: CONTENT_IMPORT_JOB,
        payload: { url: `${site.origin}/`, mode: "import" },
        status: "queued",
        userId: session.user.id,
      });
    }
  });
  revalidatePath(PATH);
}

/** Neu beginnen – Verbindungen und übernommene Daten bleiben */
export async function resetUmzugAction(): Promise<void> {
  const { tenant } = await requirePermission("import:run");
  await withTenant(db, tenant.tenantId, (tx) => resetMigrationPlan(tx));
  revalidatePath("/einstellungen/umzug");
  go("system");
}
