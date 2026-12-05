"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { findApp } from "@wawisys/apps";
import { AppError, installApp, joinAppWaitlist, uninstallApp, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission, requireTenant } from "@/lib/session";

export type AppActionResult = { ok: true } | { ok: false; error: string };

const appId = z.string().min(1).max(64);

/**
 * App installieren: nur „Live“-Apps aus dem Katalog, mit genau den Rechten, die der Katalog
 * anfordert. installApp lehnt jedes Recht ab, das die Person selbst nicht hat.
 */
export async function installAppAction(id: string): Promise<AppActionResult> {
  const { session, tenant } = await requirePermission("apps:write");
  const parsed = appId.safeParse(id);
  const app = parsed.success ? findApp(parsed.data) : undefined;
  if (!app) return { ok: false, error: "Diese App gibt es nicht." };
  if (app.status !== "live") {
    return { ok: false, error: "Diese App lässt sich nicht installieren." };
  }
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      installApp(tx, tenant.tenantId, {
        appId: app.id,
        permissions: app.berechtigungen,
        userId: session.user.id,
        role: tenant.role,
      }),
    );
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: error.message };
    throw error;
  }
  revalidatePath("/apps");
  revalidatePath(`/apps/${app.slug}`);
  return { ok: true };
}

/** App entfernen: Freigabe endet sofort, der Verlauf bleibt */
export async function uninstallAppAction(id: string): Promise<AppActionResult> {
  const { session, tenant } = await requirePermission("apps:write");
  const app = findApp(appId.safeParse(id).data ?? "");
  if (!app) return { ok: false, error: "Diese App gibt es nicht." };
  const removed = await withTenant(db, tenant.tenantId, (tx) =>
    uninstallApp(tx, { appId: app.id, userId: session.user.id }),
  );
  if (!removed) return { ok: false, error: "Die App ist nicht installiert." };
  revalidatePath("/apps");
  revalidatePath(`/apps/${app.slug}`);
  return { ok: true };
}

/** „Benachrichtigen, wenn verfügbar“ – jede Rolle darf sich eintragen */
export async function notifyAppAction(id: string): Promise<AppActionResult> {
  const { session, tenant } = await requireTenant();
  const app = findApp(appId.safeParse(id).data ?? "");
  if (!app || app.status !== "soon") return { ok: false, error: "Diese App gibt es schon." };
  await withTenant(db, tenant.tenantId, (tx) =>
    joinAppWaitlist(tx, tenant.tenantId, { appId: app.id, userId: session.user.id }),
  );
  revalidatePath(`/apps/${app.slug}`);
  return { ok: true };
}
