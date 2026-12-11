"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deleteNewsletterSubscriber, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/** Eintrag löschen (W4) – die Adresse kann sich danach neu anmelden */
export async function deleteNewsletterAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("customers:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteNewsletterSubscriber(tx, id.data));
  revalidatePath("/kunden/newsletter");
}
