"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  addDomain,
  deleteDomain,
  DomainError,
  getDomain,
  parseDomainInput,
  restartDomainCheck,
  schema,
  setPrimaryDomain,
  withTenant,
  wwwCompanion,
} from "@wawisys/db";
import { deleteIngress, mittwaldConfig } from "@/lib/custom-domains";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";

export interface DomainState {
  error?: string;
  values?: { hostname: string };
}

const PATH = "/einstellungen/domains";
const idSchema = z.uuid();

export async function addDomainAction(_prev: DomainState, form: FormData): Promise<DomainState> {
  const { tenant } = await requirePermission("domains:write");
  const input = String(form.get("hostname") ?? "");
  const parsed = parseDomainInput(input, new URL(env.SHOPS_BASE_URL).hostname);
  if (!parsed.ok) return { error: parsed.error, values: { hostname: input } };
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      const [shop] = await tx.select({ id: schema.shops.id }).from(schema.shops);
      if (!shop) throw new DomainError("Kein Shop gefunden.");
      await addDomain(tx, tenant.tenantId, shop.id, parsed.hostname);
    });
    // Zur Hauptdomain gehört www (und umgekehrt); es leitet später auf die Hauptadresse
    const companion = wwwCompanion(parsed.hostname);
    if (companion) {
      await withTenant(db, tenant.tenantId, async (tx) => {
        const [shop] = await tx.select({ id: schema.shops.id }).from(schema.shops);
        await addDomain(tx, tenant.tenantId, shop!.id, companion);
      }).catch((error: unknown) => {
        // Schon verbunden oder Höchstzahl erreicht – die eingegebene Domain zählt
        if (!(error instanceof DomainError)) throw error;
      });
    }
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, values: { hostname: input } };
    throw error;
  }
  revalidatePath(PATH);
  return {};
}

export async function checkNowAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("domains:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => restartDomainCheck(tx, tenant.tenantId, id.data));
  revalidatePath(PATH);
}

export async function setPrimaryAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("domains:write");
  const raw = form.get("id");
  const id = raw === "none" ? null : idSchema.safeParse(raw).data;
  if (id === undefined) return;
  await withTenant(db, tenant.tenantId, (tx) => setPrimaryDomain(tx, id));
  revalidatePath(PATH);
}

/** Entfernen: erst den Ingress bei mittwald, dann den Eintrag (sonst bliebe ein Ingress übrig) */
export async function deleteDomainAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("domains:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  const domain = await withTenant(db, tenant.tenantId, (tx) => getDomain(tx, id.data));
  if (!domain) return;
  const config = mittwaldConfig();
  if (config && domain.ingressId) await deleteIngress(config, domain.ingressId);
  await withTenant(db, tenant.tenantId, (tx) => deleteDomain(tx, domain.id));
  revalidatePath(PATH);
}
