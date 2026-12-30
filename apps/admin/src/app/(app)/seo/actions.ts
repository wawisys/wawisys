"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  parseVerificationCode,
  SEO_LIMITS,
  setAiCrawlers,
  setSeoFields,
  setSiteVerification,
  SITE_VERIFICATIONS,
  type SiteVerification,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { seoFaqSchema } from "@/lib/seo-faq";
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
  seoFaq: seoFaqSchema,
});

export async function saveSeoAction(_prev: SeoState, form: FormData): Promise<SeoState> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = schema.safeParse({
    kind: form.get("kind"),
    id: form.get("id"),
    seoTitle: String(form.get("seoTitle") ?? "").replace(/\s+/g, " "),
    seoDescription: String(form.get("seoDescription") ?? "").replace(/\s+/g, " "),
    seoKeyword: String(form.get("seoKeyword") ?? "").replace(/\s+/g, " "),
    seoFaq: parseJson(form.get("seoFaq")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { kind, id, ...fields } = parsed.data;
  const saved = await withTenant(db, tenant.tenantId, (tx) => setSeoFields(tx, kind, id, fields));
  if (!saved) return { error: "Diese Seite gibt es nicht mehr." };
  revalidatePath("/seo");
  return { message: "Gespeichert – der Shop zeigt es ab sofort." };
}

function parseJson(value: FormDataEntryValue | null): unknown {
  try {
    return value ? JSON.parse(String(value)) : [];
  } catch {
    return null;
  }
}

/** KI-Suchmaschinen: Crawler wie GPTBot und ClaudeBot im robots.txt zulassen oder sperren */
export async function setAiCrawlersAction(_prev: SeoState, form: FormData): Promise<SeoState> {
  const { tenant } = await requirePermission("shop:design");
  const allowed = form.get("allowed") === "1";
  await withTenant(db, tenant.tenantId, (tx) => setAiCrawlers(tx, allowed));
  revalidatePath("/seo");
  return {
    message: allowed
      ? "KI-Suchmaschinen dürfen den Shop jetzt lesen."
      : "KI-Crawler sind jetzt im robots.txt gesperrt.",
  };
}

/** Bestätigungs-Tags: Code (oder ganzer Meta-Tag) je Plattform; leer = Tag entfernen */
export async function saveSiteVerificationAction(
  _prev: SeoState,
  form: FormData,
): Promise<SeoState> {
  const { tenant } = await requirePermission("shop:design");
  const codes: SiteVerification = {};
  for (const { key, label } of SITE_VERIFICATIONS) {
    const input = z
      .string()
      .max(500, `${label}: Eingabe zu lang.`)
      .safeParse(String(form.get(key) ?? ""));
    if (!input.success) return { error: input.error.issues[0]!.message };
    const code = parseVerificationCode(key, input.data);
    if (code === null)
      return {
        error: `${label}: Bitte nur den Code oder den Meta-Tag dieser Plattform eintragen (Buchstaben, Ziffern, - und _).`,
      };
    if (code) codes[key] = code;
  }
  await withTenant(db, tenant.tenantId, (tx) => setSiteVerification(tx, codes));
  revalidatePath("/seo");
  return { message: "Gespeichert – die Tags stehen ab sofort auf jeder Seite des Shops." };
}
