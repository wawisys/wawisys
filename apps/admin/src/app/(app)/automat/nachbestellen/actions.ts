"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  deleteReorderRule,
  PurchaseError,
  saveReorderConfig,
  saveReorderRule,
  saveReorderTemplate,
  withTenant,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { executeReorder } from "@/lib/automat/reorder";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

/*
 * Nachbestellen (Sprint M21): Einschalten und Uhrzeit wie der übrige Automat nur mit
 * „automations:write“, Regeln und Vorlagen mit „purchasing:write“ – wer hier „Sofort senden“
 * einstellt, darf auch sonst Bestellungen verschicken.
 */

function done() {
  revalidatePath("/automat", "layout");
  revalidatePath("/einkauf", "layout");
  revalidatePath("/lager", "layout");
}

async function attempt(fn: () => Promise<FormState>): Promise<FormState> {
  try {
    const state = await fn();
    done();
    return state;
  } catch (error) {
    if (error instanceof PurchaseError) return { error: error.message };
    throw error;
  }
}

const configSchema = z.object({
  enabled: z.enum(["ja", "nein"], { error: "Ungültige Eingabe." }),
  hour: z.coerce.number({ error: "Uhrzeit wählen." }).int().min(0).max(23),
});

export async function saveReorderConfigAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { session, tenant } = await requirePermission("automations:write");
  const parsed = configSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const enabled = parsed.data.enabled === "ja";
  return attempt(async () => {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveReorderConfig(tx, tenant.tenantId, {
        enabled,
        hour: parsed.data.hour,
        userId: session.user.id,
      }),
    );
    return { notice: enabled ? "Nachbestellen ist an." : "Nachbestellen ist aus." };
  });
}

/** „Jetzt prüfen“: sofort, unabhängig von der Uhrzeit */
export async function checkReorderAction(_prev: FormState, _form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  await requirePermission("automations:approve");
  return attempt(async () => {
    const result = await executeReorder(tenant.tenantId, tenant.name, { force: true });
    if (!result) return { error: "Nachbestellen ist aus oder der KI Automat ist angehalten." };
    if (result.failed.length > 0)
      return { error: `Hat nicht geklappt: ${result.failed.join(" ")}` };
    if (result.created === 0) return { notice: "Geprüft – gerade ist nichts nachzubestellen." };
    return {
      notice: [
        result.sent.length > 0 ? `Verschickt: ${result.sent.join(", ")}.` : "",
        result.waiting.length > 0 ? `Wartet auf Freigabe: ${result.waiting.join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  });
}

const whole = (label: string, min: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, `${label}: ganze Zahl ab ${min}.`)
    .transform(Number)
    .refine((n) => n >= min && n <= 1_000_000, `${label}: ${min} bis 1.000.000.`);

const ruleSchema = z.object({
  variantId: z.uuid({ error: "Artikel nicht gefunden." }),
  supplierId: z.uuid({ error: "Bitte einen Lieferanten wählen." }),
  minStock: whole("Mindestbestand", 0),
  quantity: whole("Bestellmenge", 1),
  email: z.union([z.literal(""), z.email("Die E-Mail-Adresse ist ungültig.").max(254)]),
  mode: z.enum(["approval", "auto"], { error: "Bitte wählen, wie bestellt wird." }),
});

export async function saveReorderRuleAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const raw = Object.fromEntries(form);
  const parsed = ruleSchema.safeParse({ ...raw, email: String(raw.email ?? "").trim() });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return attempt(async () => {
    const { notice } = await withTenant(db, tenant.tenantId, (tx) =>
      saveReorderRule(tx, tenant.tenantId, {
        ...parsed.data,
        email: parsed.data.email || null,
        active: form.get("active") === "on",
      }),
    );
    return { notice: ["Regel gespeichert.", notice].filter(Boolean).join(" ") };
  });
}

export async function deleteReorderRuleAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("purchasing:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await withTenant(db, tenant.tenantId, (tx) => deleteReorderRule(tx, id.data));
  done();
  redirect("/automat/nachbestellen");
}

const templateSchema = z.object({
  supplierId: z.union([z.literal(""), z.uuid({ error: "Lieferant nicht gefunden." })]),
  subject: z.string().max(1000),
  body: z.string().max(20_000, "Der Text ist zu lang."),
});

export async function saveReorderTemplateAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const { tenant } = await requirePermission("purchasing:write");
  const parsed = templateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const { supplierId, subject, body } = parsed.data;
  return attempt(async () => {
    await withTenant(db, tenant.tenantId, (tx) =>
      saveReorderTemplate(tx, tenant.tenantId, { supplierId: supplierId || null, subject, body }),
    );
    return { notice: "Vorlage gespeichert." };
  });
}
