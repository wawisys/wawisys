"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createTenant, isShopSlugTaken, isValidSlug, listUserTenants } from "@wawisys/db";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireSession, TENANT_COOKIE } from "@/lib/session";
import { scheduleShopDomainSync } from "@/lib/shop-domains";
import { isUniqueViolation } from "@/lib/signup";
import type { FormState } from "../(auth)/actions";

const schema = z.object({
  companyName: z.string().trim().min(2, "Bitte den Firmennamen angeben.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "3–40 Zeichen: Kleinbuchstaben, Ziffern und einzelne Bindestriche."),
});

export async function createCompany(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession();
  const raw = Object.fromEntries(form) as Record<string, string>;
  const values = { companyName: raw.companyName ?? "", slug: raw.slug ?? "" };
  // Registrierung geschlossen (selbst gehostet): keine weiteren Firmen, nur Einladungen
  if (!env.SIGNUP_ENABLED) {
    return {
      error: "Neue Firmen lassen sich hier nicht anlegen. Bitte um eine Einladung.",
      values,
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  // Doppelklick oder zweiter Tab: nicht noch einen Tenant anlegen
  if ((await listUserTenants(db, session.user.id)).length > 0) redirect("/");
  const taken = { fieldErrors: { slug: "Diese Shop-Adresse ist schon vergeben." }, values };
  if (await isShopSlugTaken(db, parsed.data.slug)) return taken;

  let tenantId: string;
  try {
    tenantId = await createTenant(db, {
      ownerUserId: session.user.id,
      ...parsed.data,
      plan: env.SELF_HOSTED ? "internal" : "free",
    });
    scheduleShopDomainSync();
  } catch (error) {
    if (isUniqueViolation(error)) return taken;
    throw error;
  }
  (await cookies()).set(TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/");
}
