import {
  createTenant,
  eq,
  isShopSlugTaken,
  isValidSlug,
  listUserTenants,
  schema,
} from "@wawisys/db";
import { db } from "./db";
import { env } from "./env";
import { scheduleShopDomainSync } from "./shop-domains";

/**
 * Legt nach der bestätigten Adresse Tenant, Owner-Mitgliedschaft und Shop aus den Angaben der
 * Registrierung an. Ist der Slug inzwischen vergeben oder fehlt etwas, passiert nichts – dann
 * führt die App beim ersten Aufruf auf /onboarding, vorausgefüllt mit diesen Angaben.
 */
export async function createTenantFromSignup(userId: string): Promise<string | null> {
  const found = await db.query.user.findFirst({ where: eq(schema.user.id, userId) });
  if (!found?.signupCompany || !found.signupSlug) return null;
  if ((await listUserTenants(db, userId)).length > 0) return null;
  if (!isValidSlug(found.signupSlug) || (await isShopSlugTaken(db, found.signupSlug))) return null;

  try {
    const tenantId = await createTenant(db, {
      ownerUserId: userId,
      companyName: found.signupCompany,
      slug: found.signupSlug,
      plan: env.SELF_HOSTED ? "internal" : "free",
    });
    scheduleShopDomainSync();
    return tenantId;
  } catch (error) {
    // Gleichzeitige Registrierung mit demselben Slug: Onboarding fragt nach einem anderen.
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}
