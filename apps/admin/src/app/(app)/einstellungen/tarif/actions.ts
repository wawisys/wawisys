"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAiRuns, isBilling, isPlanId, type AiRuns, type Billing, type PlanId } from "@wawisys/db";
import { cancelSubscription, startSubscription, TARIFF_PATH } from "@/lib/billing";
import { requirePermission } from "@/lib/session";

export interface TariffState {
  error?: string;
}

const startSchema = z.object({
  plan: z
    .string()
    .refine(isPlanId, "Bitte einen Tarif wählen.")
    .transform((v) => v as PlanId),
  billing: z
    .string()
    .refine(isBilling, "Bitte monatlich oder jährlich wählen.")
    .transform((v) => v as Billing),
  /** Zusatzpaket „+ KI“: Läufe im Monat, 0 = ohne */
  aiRuns: z.coerce
    .number()
    .refine(isAiRuns, "Bitte ein KI-Paket wählen.")
    .transform((v) => v as AiRuns),
});

/** Abschluss starten → weiter zu PayPal (Bestätigung dort, Rückkehr über /api/paypal/rueckkehr) */
export async function startSubscriptionAction(
  _prev: TariffState,
  form: FormData,
): Promise<TariffState> {
  const { session, tenant } = await requirePermission("billing:write");
  const parsed = startSchema.safeParse({
    plan: form.get("plan"),
    billing: form.get("billing"),
    aiRuns: form.get("aiRuns") ?? "0",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const result = await startSubscription({
    tenantId: tenant.tenantId,
    userId: session.user.id,
    ...parsed.data,
  });
  if (!result.ok) return { error: result.error };
  redirect(result.redirect);
}

export async function cancelSubscriptionAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("billing:write");
  const id = z.uuid().safeParse(form.get("subscriptionId"));
  if (!id.success) redirect(`${TARIFF_PATH}?hinweis=fehler`);
  const result = await cancelSubscription(tenant.tenantId, id.data);
  redirect(`${TARIFF_PATH}?hinweis=${result.ok ? "gekuendigt" : "kuendigung-fehlgeschlagen"}`);
}
