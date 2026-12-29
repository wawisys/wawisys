"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createSellingPlan,
  CUSTOMER_ACTION_KEYS,
  deleteSellingPlan,
  AFTER_FAILURE,
  MAX_RETRIES,
  OUT_OF_STOCK,
  createDemoSubscriptions,
  PlanError,
  PortalError,
  removeDemoSubscriptions,
  saveCancelReasons,
  saveSubscriptionSettings,
  setPlanAssignments,
  setProductSubscriptionOnly,
  updateSellingPlan,
  withTenant,
  type CustomerAction,
} from "@wawisys/db";
import type { FormState } from "../../../(auth)/actions";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { parsePlanForm, parseReasonsForm } from "./schema";

const text = (form: FormData) => (name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const renewalSchema = z.object({
  reminderDays: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(0, "Zwischen 0 und 14 Tagen.")
    .max(14, "Zwischen 0 und 14 Tagen."),
  outOfStock: z.enum(OUT_OF_STOCK, { message: "Bitte eine Möglichkeit wählen." }),
  // „1, 3, 7“ → [1, 3, 7]: Tage nach dem Termin, aufsteigend, höchstens 5; leer = kein Versuch
  retryDays: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return [];
      const days = v
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map(Number);
      const ascending = days.every((d, i) => i === 0 || d > days[i - 1]!);
      if (
        days.length > MAX_RETRIES ||
        !ascending ||
        days.some((d) => !Number.isInteger(d) || d < 1 || d > 30)
      ) {
        ctx.addIssue({
          code: "custom",
          message: `Bis zu ${MAX_RETRIES} Tage zwischen 1 und 30, aufsteigend, z. B. „1, 3, 7“.`,
        });
      }
      return days;
    }),
  afterFailure: z.enum(AFTER_FAILURE, { message: "Bitte eine Möglichkeit wählen." }),
  invoiceReminderDays: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(0, "Zwischen 0 und 30 Tagen.")
    .max(30, "Zwischen 0 und 30 Tagen."),
  maxPauseDays: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(1, "Zwischen 1 und 365 Tagen.")
    .max(365, "Zwischen 1 und 365 Tagen."),
  maxRescheduleDays: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(1, "Zwischen 1 und 90 Tagen.")
    .max(90, "Zwischen 1 und 90 Tagen."),
});

export async function saveSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("subscriptions:write");
  const actions = form
    .getAll("customerActions")
    .filter((a): a is CustomerAction => CUSTOMER_ACTION_KEYS.includes(a as CustomerAction));
  const renewal = renewalSchema.safeParse({
    reminderDays: text(form)("reminderDays"),
    outOfStock: text(form)("outOfStock") || "skip",
    retryDays: text(form)("retryDays"),
    afterFailure: text(form)("afterFailure") || "pause",
    invoiceReminderDays: text(form)("invoiceReminderDays"),
    maxPauseDays: text(form)("maxPauseDays"),
    maxRescheduleDays: text(form)("maxRescheduleDays"),
  });
  if (!renewal.success) {
    return {
      error: "Bitte prüfe die markierten Felder.",
      fieldErrors: Object.fromEntries(
        renewal.error.issues.map((i) => [String(i.path[0]), i.message]),
      ),
    };
  }
  await withTenant(db, tenant.tenantId, (tx) =>
    saveSubscriptionSettings(tx, tenant.tenantId, {
      enabled: form.get("enabled") === "on",
      invoiceMode: form.get("invoiceMode") === "on",
      customerActions: actions,
      ...renewal.data,
    }),
  );
  revalidatePath("/einstellungen/abos");
  return { notice: "Einstellungen gespeichert." };
}

/** Kündigungsgründe mit Rückhalteangebot (S6) */
export async function saveReasonsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("subscriptions:write");
  const result = parseReasonsForm(text(form));
  if (!result.ok) return { error: result.error };
  await withTenant(db, tenant.tenantId, (tx) =>
    saveCancelReasons(tx, tenant.tenantId, result.reasons),
  );
  revalidatePath("/einstellungen/abos");
  return { notice: "Kündigungsgründe gespeichert." };
}

const assignmentSchema = z.object({
  productIds: z.array(z.uuid()).max(5000),
  variantIds: z.array(z.uuid()).max(10000),
  categoryIds: z.array(z.uuid()).max(500),
  subscriptionOnly: z.array(z.uuid()).max(5000),
});

/**
 * Abo-Plan anlegen oder ändern – mit Zuordnung („Gilt für“) und „nur im Abo“ in einem Schritt.
 */
export async function savePlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { tenant } = await requirePermission("subscriptions:write");
  const id = z
    .uuid()
    .optional()
    .safeParse(form.get("id") || undefined);
  if (!id.success) return { error: "Abo-Plan nicht gefunden." };
  const assignments = assignmentSchema.safeParse({
    productIds: form.getAll("productIds"),
    variantIds: form.getAll("variantIds"),
    categoryIds: form.getAll("categoryIds"),
    subscriptionOnly: form.getAll("subscriptionOnly"),
  });
  if (!assignments.success) return { error: "Auswahl ungültig. Bitte die Seite neu laden." };
  const result = parsePlanForm(text(form), form.get("active") === "on");
  if (!result.ok) {
    // React setzt das Formular nach der Aktion zurück – Eingaben und Auswahl zurückgeben
    const values: Record<string, string> = {};
    for (const [key, value] of form.entries()) if (typeof value === "string") values[key] = value;
    values.active = form.get("active") === "on" ? "on" : "";
    values.productIds = assignments.data.productIds.join(",");
    values.variantIds = assignments.data.variantIds.join(",");
    values.categoryIds = assignments.data.categoryIds.join(",");
    values.subscriptionOnly = assignments.data.subscriptionOnly.join(",");
    return {
      fieldErrors: result.fieldErrors,
      error: "Bitte die markierten Felder prüfen.",
      values,
    };
  }
  const { productIds, variantIds, categoryIds, subscriptionOnly } = assignments.data;
  let planId: string | null;
  try {
    planId = await withTenant(db, tenant.tenantId, async (tx) => {
      const saved = id.data
        ? (await updateSellingPlan(tx, id.data, result.data))
          ? id.data
          : null
        : await createSellingPlan(tx, tenant.tenantId, result.data);
      if (!saved) return null;
      await setPlanAssignments(tx, tenant.tenantId, saved, {
        productIds,
        categoryIds,
        variantIds,
      });
      // „Nur im Abo“ gilt für den Artikel; das Formular zeigt es bei jedem Artikel
      for (const productId of productIds)
        await setProductSubscriptionOnly(tx, productId, subscriptionOnly.includes(productId));
      return saved;
    });
  } catch (error) {
    if (error instanceof PlanError) return { error: error.message };
    return { error: "Artikel, Variante oder Kategorie nicht gefunden. Bitte die Seite neu laden." };
  }
  if (!planId) return { error: "Abo-Plan nicht gefunden." };
  revalidatePath("/einstellungen/abos");
  revalidatePath(`/einstellungen/abos/${planId}`);
  if (!id.data) redirect(`/einstellungen/abos/${planId}?neu=1`);
  return { notice: "Abo-Plan gespeichert. Bestehende Abos behalten ihre Bedingungen." };
}

export async function deletePlanAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("subscriptions:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteSellingPlan(tx, id.data));
  revalidatePath("/einstellungen/abos");
  redirect("/einstellungen/abos");
}

/** 50 Demo-Abos anlegen (nur im Entwurf) – zum Vorstellen von Liste, Kalender und Prognose */
export async function createDemoAction(): Promise<void> {
  const { tenant, session } = await requirePermission("subscriptions:write");
  await withTenant(db, tenant.tenantId, (tx) =>
    createDemoSubscriptions(tx, tenant.tenantId, session.user.id).catch((error: unknown) => {
      // Schon vorhanden oder Shop geöffnet: Seite zeigt den Stand, nichts weiter zu tun
      if (!(error instanceof PortalError)) throw error;
      return 0;
    }),
  );
  revalidatePath("/einstellungen/abos");
  revalidatePath("/abos");
}

/** Demo-Abos entfernen: offene Testbestellungen storniert, Abos und Kunden gelöscht */
export async function removeDemoAction(): Promise<void> {
  const { tenant } = await requirePermission("subscriptions:write");
  await withTenant(db, tenant.tenantId, (tx) => removeDemoSubscriptions(tx, tenant.tenantId));
  revalidatePath("/einstellungen/abos");
  revalidatePath("/abos");
}
