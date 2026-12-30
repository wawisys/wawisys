import { and, desc, eq, isNull } from "drizzle-orm";
import type { Tx } from "../client.js";
import { can, PERMISSIONS, type Permission, type Role } from "../roles.js";
import { appInstallations, appWaitlist, user } from "../schema/index.js";

/* App-Marktplatz (Sprint F1). Alle Funktionen erwarten withTenant. */

export class AppError extends Error {}

export type AppInstallation = typeof appInstallations.$inferSelect;

/** Aktive Installationen dieser Firma */
export async function listInstalledApps(tx: Tx): Promise<AppInstallation[]> {
  return tx.select().from(appInstallations).where(isNull(appInstallations.uninstalledAt));
}

/** Ist diese App bei der Firma installiert? (z. B. Feed nur mit App) */
export async function isAppInstalled(tx: Tx, appId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: appInstallations.id })
    .from(appInstallations)
    .where(and(eq(appInstallations.appId, appId), isNull(appInstallations.uninstalledAt)))
    .limit(1);
  return Boolean(row);
}

/**
 * App installieren. Die Rechte prüft die Rolle der installierenden Person: Eine App bekommt nie
 * ein Recht, das diese Person selbst nicht hat. Ob die App die Rechte überhaupt anfordert, prüft
 * der Aufrufer gegen den Katalog (packages/apps).
 */
export async function installApp(
  tx: Tx,
  tenantId: string,
  input: { appId: string; permissions: Permission[]; userId: string; role: Role },
): Promise<AppInstallation> {
  for (const permission of input.permissions) {
    if (!Object.hasOwn(PERMISSIONS, permission)) {
      throw new AppError(`Unbekannte Berechtigung „${permission}“.`);
    }
    if (!can(input.role, permission)) {
      throw new AppError(
        `Die App braucht „${PERMISSIONS[permission]}“ – dieses Recht hast du selbst nicht.`,
      );
    }
  }
  const [active] = await tx
    .select({ id: appInstallations.id })
    .from(appInstallations)
    .where(and(eq(appInstallations.appId, input.appId), isNull(appInstallations.uninstalledAt)));
  if (active) throw new AppError("Die App ist schon installiert.");
  const [row] = await tx
    .insert(appInstallations)
    .values({
      tenantId,
      appId: input.appId,
      grantedPermissions: [...new Set(input.permissions)],
      installedBy: input.userId,
    })
    .returning();
  return row!;
}

/** App entfernen: Die Zeile bleibt als Verlauf, die Rechte gelten ab sofort nicht mehr */
export async function uninstallApp(
  tx: Tx,
  input: { appId: string; userId: string },
): Promise<boolean> {
  const removed = await tx
    .update(appInstallations)
    .set({ uninstalledAt: new Date(), uninstalledBy: input.userId })
    .where(and(eq(appInstallations.appId, input.appId), isNull(appInstallations.uninstalledAt)))
    .returning({ id: appInstallations.id });
  return removed.length > 0;
}

export interface AppEvent {
  appId: string;
  action: "installed" | "uninstalled";
  at: Date;
  by: string | null;
}

/** Verlauf einer App (oder aller Apps): installiert und entfernt, neueste zuerst */
export async function listAppEvents(tx: Tx, appId?: string, limit = 50): Promise<AppEvent[]> {
  const rows = await tx
    .select({
      appId: appInstallations.appId,
      installedAt: appInstallations.installedAt,
      installedBy: appInstallations.installedBy,
      uninstalledAt: appInstallations.uninstalledAt,
      uninstalledBy: appInstallations.uninstalledBy,
    })
    .from(appInstallations)
    .where(appId ? eq(appInstallations.appId, appId) : undefined)
    .orderBy(desc(appInstallations.installedAt))
    .limit(limit);
  const ids = [
    ...new Set(rows.flatMap((r) => [r.installedBy, r.uninstalledBy]).filter((v) => v !== null)),
  ];
  const names = new Map<string, string>();
  for (const id of ids) {
    const [u] = await tx.select({ email: user.email }).from(user).where(eq(user.id, id));
    if (u) names.set(id, u.email);
  }
  const events: AppEvent[] = [];
  for (const r of rows) {
    events.push({
      appId: r.appId,
      action: "installed",
      at: r.installedAt,
      by: r.installedBy ? (names.get(r.installedBy) ?? null) : null,
    });
    if (r.uninstalledAt) {
      events.push({
        appId: r.appId,
        action: "uninstalled",
        at: r.uninstalledAt,
        by: r.uninstalledBy ? (names.get(r.uninstalledBy) ?? null) : null,
      });
    }
  }
  return events.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

/** „Benachrichtigen, wenn verfügbar“ – doppelt eintragen ist kein Fehler */
export async function joinAppWaitlist(
  tx: Tx,
  tenantId: string,
  input: { appId: string; userId: string },
): Promise<void> {
  await tx
    .insert(appWaitlist)
    .values({ tenantId, ...input })
    .onConflictDoNothing();
}

/** Apps, für die diese Person auf der Liste steht */
export async function listAppWaitlist(tx: Tx, userId: string): Promise<string[]> {
  const rows = await tx
    .select({ appId: appWaitlist.appId })
    .from(appWaitlist)
    .where(eq(appWaitlist.userId, userId));
  return rows.map((r) => r.appId);
}
