"use server";

import { rm } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DELETE_TENANT_REFUSALS, deleteTenant, eq, schema, withTenant } from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission, TENANT_COOKIE } from "@/lib/session";
import { ImageError, storeLogo } from "@wawisys/media";
import { STORAGE_ROOT, tenantDir } from "@/lib/storage";
import { companySchema } from "./schema";

const FIELDS = [
  "legalName",
  "street",
  "postalCode",
  "city",
  "country",
  "email",
  "phone",
  "vatId",
  "taxNumber",
  "bankAccountHolder",
  "iban",
  "bic",
] as const;

export async function saveCompany(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("settings:write");
  const values: Record<string, string> = {};
  for (const field of FIELDS) values[field] = String(form.get(field) ?? "");
  const parsed = companySchema.safeParse({
    ...values,
    smallBusiness: form.get("smallBusiness") === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  const { smallBusiness, ...profile } = parsed.data;

  let logoPath: string | undefined;
  const logo = form.get("logo");
  if (logo instanceof File && logo.size > 0) {
    try {
      logoPath = await storeLogo(
        STORAGE_ROOT,
        tenantDir(tenant.tenantId),
        Buffer.from(await logo.arrayBuffer()),
      );
    } catch (error) {
      if (error instanceof ImageError) return { fieldErrors: { logo: error.message }, values };
      throw error;
    }
  }

  await withTenant(db, tenant.tenantId, async (tx) => {
    await tx
      .update(schema.companyProfiles)
      .set({ ...profile, ...(logoPath ? { logoPath } : {}) })
      .where(eq(schema.companyProfiles.tenantId, tenant.tenantId));
    await tx
      .update(schema.tenants)
      .set({ taxMode: smallBusiness ? "small_business" : "regular" })
      .where(eq(schema.tenants.id, tenant.tenantId));
  });
  revalidatePath("/einstellungen/firma");
  return { notice: "Gespeichert.", values };
}

/**
 * Firma endgültig löschen (nur Inhaber). Bestätigung: Firmenname eintippen. Sperrgründe prüft
 * die Datenbank (echte Rechnungen, laufender Tarif, eigene Domain, interne Firma).
 */
export async function deleteCompanyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { session, tenant } = await requirePermission("billing:write");
  if (String(form.get("confirm") ?? "").trim() !== tenant.name) {
    return { error: `Bitte tippe zur Bestätigung „${tenant.name}“ genau so ein.` };
  }
  const refusal = await deleteTenant(db, tenant.tenantId, session.user.id);
  if (refusal) return { error: DELETE_TENANT_REFUSALS[refusal] };
  // Bilder, Schriften und Test-Rechnungen der Firma
  for (const dir of [
    tenantDir(tenant.tenantId),
    path.posix.join("invoices", tenant.tenantId),
    path.posix.join("archive", tenant.tenantId),
  ]) {
    await rm(path.join(STORAGE_ROOT, dir), { recursive: true, force: true }).catch((error) =>
      console.error("Dateien der gelöschten Firma bleiben liegen", dir, error),
    );
  }
  (await cookies()).delete(TENANT_COOKIE);
  redirect("/");
}
