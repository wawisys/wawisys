"use server";

import { revalidatePath } from "next/cache";
import { recordAcceptances } from "@wawisys/db";
import { LEGAL_VERSIONS } from "@wawisys/legal";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/**
 * Neuen Stand von AGB und AVV bestätigen. Nur Inhaber (billing:write = Vertragspartner); die
 * Checkbox ist Pflicht, gespeichert wird je Dokument der aktuelle Stand.
 */
export async function acceptLegalAction(form: FormData): Promise<void> {
  const { session } = await requirePermission("billing:write");
  if (form.get("acceptTerms") !== "on") return;
  await recordAcceptances(db, session.user.id, LEGAL_VERSIONS);
  revalidatePath("/", "layout");
}
