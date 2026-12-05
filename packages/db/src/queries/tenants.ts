import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database, Executor } from "../client.js";
import { withTenant } from "../client.js";
import { companyProfiles, memberships, shippingZones, shops, tenants } from "../schema/index.js";

export interface CreateTenantInput {
  ownerUserId: string;
  companyName: string;
  slug: string;
  /** „internal“: ohne Tarif und Grenzen (selbst gehostet, Demo). Standard „free“. */
  plan?: "free" | "internal";
}

/**
 * Legt Tenant, Owner-Mitgliedschaft, Firmenprofil und Shop in einer Transaktion an.
 * Die Tenant-ID entsteht hier, damit schon das erste INSERT im eigenen RLS-Kontext läuft –
 * eine Hintertür für „noch kein Tenant“ braucht es nicht.
 */
export async function createTenant(db: Database, input: CreateTenantInput): Promise<string> {
  const tenantId = randomUUID();
  await withTenant(db, tenantId, async (tx) => {
    await tx.insert(tenants).values({
      id: tenantId,
      name: input.companyName,
      slug: input.slug,
      plan: input.plan ?? "free",
    });
    await tx.insert(memberships).values({ tenantId, userId: input.ownerUserId, role: "owner" });
    await tx.insert(companyProfiles).values({ tenantId, legalName: input.companyName });
    await tx.insert(shops).values({ tenantId, name: input.companyName, slug: input.slug });
    // Startzone, damit der Warenkorb sofort Versandkosten zeigt; anpassbar unter Einstellungen → Versand
    await tx
      .insert(shippingZones)
      .values({ tenantId, name: "Deutschland", countries: ["DE"], price: 490, freeFrom: 5000 });
  });
  return tenantId;
}

export const DELETE_TENANT_REFUSALS = {
  not_owner: "Nur die Inhaberin oder der Inhaber kann die Firma löschen.",
  internal: "Diese Firma gehört zu wawisys und lässt sich nicht löschen.",
  invoices:
    "Die Firma hat echte Rechnungen – die müssen aufbewahrt werden. Löschen geht nur mit Testrechnungen.",
  subscription: "Bitte zuerst den Tarif unter Mehr → Abo-Tarif kündigen.",
  domains: "Bitte zuerst die eigenen Domains unter Mehr → Domains entfernen.",
} as const;
export type DeleteTenantRefusal = keyof typeof DELETE_TENANT_REFUSALS;

/**
 * Firma endgültig löschen – mit allen Artikeln, Bestellungen, Kunden, Abos und Zugängen
 * (SECURITY DEFINER `delete_tenant`, prüft Inhaber und Sperrgründe). null = gelöscht.
 * Dateien im Speicher räumt der Aufrufer weg.
 */
export async function deleteTenant(
  db: Executor,
  tenantId: string,
  userId: string,
): Promise<DeleteTenantRefusal | null> {
  const [row] = await db.execute<{ refusal: DeleteTenantRefusal | null }>(
    sql`select delete_tenant(${tenantId}::uuid, ${userId}) as refusal`,
  );
  return row?.refusal ?? null;
}
