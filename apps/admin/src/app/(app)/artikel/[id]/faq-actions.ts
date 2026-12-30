"use server";

import { z } from "zod";
import { setSeoFields, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { seoFaqSchema } from "@/lib/seo-faq";
import { requirePermission } from "@/lib/session";

/* Häufige Fragen direkt am Artikel – dieselben wie im SEO-Bereich (Recht products:write) */

export interface FaqState {
  error?: string;
  notice?: string;
}

export async function saveProductFaqAction(_prev: FaqState, form: FormData): Promise<FaqState> {
  const { tenant } = await requirePermission("products:write");
  const id = z.uuid().safeParse(form.get("productId"));
  if (!id.success) return { error: "Artikel nicht gefunden." };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("faq") ?? ""));
  } catch {
    return { error: "Die Fragen konnten nicht gelesen werden. Bitte neu laden." };
  }
  const faq = seoFaqSchema.safeParse(raw);
  if (!faq.success) return { error: faq.error.issues[0]!.message };
  const saved = await withTenant(db, tenant.tenantId, (tx) =>
    setSeoFields(tx, "product", id.data, { seoFaq: faq.data }),
  );
  if (!saved) return { error: "Diesen Artikel gibt es nicht mehr." };
  // Kein revalidatePath: Die Seite baut das Artikelformular nach jeder Änderung neu auf, noch
  // nicht gespeicherte Eingaben darin gingen verloren.
  return { notice: "Gespeichert – der Shop zeigt die Fragen ab sofort unter dem Artikel." };
}
