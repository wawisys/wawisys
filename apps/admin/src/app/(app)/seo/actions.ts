"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { SEO_LIMITS, setSeoFields, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/* SEO-Bereich: eigener Titel und eigene Meta-Beschreibung je Seite – Recht shop:design */

export interface SeoState {
  error?: string;
  message?: string;
}

const schema = z.object({
  kind: z.enum(["home", "category", "product", "page", "post"], {
    message: "Unbekannte Art der Seite.",
  }),
  id: z.string().uuid("Unbekannte Seite."),
  seoTitle: z
    .string()
    .trim()
    .max(SEO_LIMITS.titleChars, `Titel höchstens ${SEO_LIMITS.titleChars} Zeichen.`),
  seoKeyword: z
    .string()
    .trim()
    .max(SEO_LIMITS.keywordChars, `Hauptkeyword höchstens ${SEO_LIMITS.keywordChars} Zeichen.`),
  seoDescription: z
    .string()
    .trim()
    .max(
      SEO_LIMITS.descriptionChars,
      `Beschreibung höchstens ${SEO_LIMITS.descriptionChars} Zeichen.`,
    ),
});

export async function saveSeoAction(_prev: SeoState, form: FormData): Promise<SeoState> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = schema.safeParse({
    kind: form.get("kind"),
    id: form.get("id"),
    seoTitle: String(form.get("seoTitle") ?? "").replace(/\s+/g, " "),
    seoDescription: String(form.get("seoDescription") ?? "").replace(/\s+/g, " "),
    seoKeyword: String(form.get("seoKeyword") ?? "").replace(/\s+/g, " "),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { kind, id, ...fields } = parsed.data;
  const saved = await withTenant(db, tenant.tenantId, (tx) => setSeoFields(tx, kind, id, fields));
  if (!saved) return { error: "Diese Seite gibt es nicht mehr." };
  revalidatePath("/seo");
  return { message: "Gespeichert – der Shop zeigt es ab sofort." };
}
