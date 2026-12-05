import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  can,
  listUserTenants,
  userBlockReason,
  type Permission,
  type UserTenant,
} from "@wawisys/db";
import { auth, type Session } from "./auth";
import { db } from "./db";

export const TENANT_COOKIE = "wws_tenant";

export const getSession = cache(async (): Promise<Session | null> => {
  return auth.api.getSession({ headers: await headers() });
});

/**
 * Vom Betreiber gesperrt (Sprint B)? Die Sitzungen sind dann gelöscht, aber der Cookie-Cache von
 * Better Auth trägt eine Sitzung noch bis zu 5 Minuten – deshalb hier zusätzlich prüfen.
 */
export const isUserBlocked = cache(
  async (userId: string): Promise<boolean> => (await userBlockReason(db, userId)) !== null,
);

/** Angemeldet oder Weiterleitung zum Login. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isUserBlocked(session.user.id)) redirect("/gesperrt");
  return session;
}

export interface TenantContext {
  session: Session;
  tenant: UserTenant;
  tenants: UserTenant[];
}

/**
 * Angemeldet und Mitglied in mindestens einem Tenant. Aktiv ist der Tenant aus dem Cookie,
 * sofern das Konto dort Mitglied ist, sonst der erste. Ohne Mitgliedschaft → /onboarding; sind
 * alle Firmen vom Betreiber gesperrt → /gesperrt.
 */
export const requireTenant = cache(async (): Promise<TenantContext> => {
  const session = await requireSession();
  const context = await getTenantContext(session);
  if (!context) {
    const all = await listUserTenants(db, session.user.id);
    redirect(all.length > 0 ? "/gesperrt" : "/onboarding");
  }
  return context;
});

/**
 * Wie requireTenant, aber ohne Weiterleitung – für API-Routen, die mit JSON antworten.
 * null, wenn nicht angemeldet oder ohne Mitgliedschaft.
 */
export async function getTenantContext(given?: Session | null): Promise<TenantContext | null> {
  const session = given ?? (await getSession());
  if (!session) return null;
  if (await isUserBlocked(session.user.id)) return null;
  // Gesperrte Firmen (Sprint B) sind nicht wählbar
  const tenants = (await listUserTenants(db, session.user.id)).filter((t) => !t.blocked);
  if (tenants.length === 0) return null;
  const wanted = (await cookies()).get(TENANT_COOKIE)?.value;
  const tenant = tenants.find((t) => t.tenantId === wanted) ?? tenants[0]!;
  return { session, tenant, tenants };
}

/** Darf die aktive Rolle eins dieser Rechte? */
export function allowed(context: TenantContext, permission: Permission | Permission[]): boolean {
  const wanted = Array.isArray(permission) ? permission : [permission];
  return wanted.some((p) => can(context.tenant.role, p));
}

/**
 * Wie requireTenant, aber nur mit dem Recht (bei einer Liste: einem davon). Ohne Recht geht es
 * zum Dashboard – das sieht jede Rolle.
 */
export async function requirePermission(
  permission: Permission | Permission[],
): Promise<TenantContext> {
  const context = await requireTenant();
  if (!allowed(context, permission)) redirect("/");
  return context;
}
