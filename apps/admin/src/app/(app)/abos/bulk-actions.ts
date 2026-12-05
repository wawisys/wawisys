"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueueBulk, previewBulk, withTenant, type BulkAction } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { parseBulk } from "./bulk";

/**
 * Massenaktion starten (Sprint S5): Vorschau noch einmal rechnen, nur die passenden Abos als
 * Hintergrund-Job einreihen, zurück zur Liste mit Stand des Jobs.
 */
export async function startBulkAction(form: FormData): Promise<void> {
  const { tenant, session } = await requirePermission("subscriptions:write");
  const ids = z.array(z.uuid()).max(500).safeParse(form.getAll("ids"));
  const bulk: BulkAction | null = parseBulk(
    Object.fromEntries(form.entries()) as Record<string, string>,
  );
  if (!ids.success || !bulk) redirect("/abos");
  const jobId = await withTenant(db, tenant.tenantId, async (tx) => {
    const preview = await previewBulk(tx, ids.data, bulk);
    const ok = preview.filter((p) => p.ok).map((p) => p.id);
    return ok.length > 0 ? enqueueBulk(tx, tenant.tenantId, ok, bulk, session.user.id) : null;
  });
  redirect(jobId ? `/abos?massen=${jobId}` : "/abos");
}
