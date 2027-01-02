"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  createCustomApp,
  CustomAppError,
  deleteCustomApp,
  isBlockPosition,
  refreshAppBlocks,
  setAppBlockPosition,
  type BlockPosition,
  removeCustomAppInstallation,
  rotateCustomAppSecret,
  updateCustomApp,
  withTenant,
  type CustomAppInput,
} from "@wawisys/db";
import { pageUrlProblem, readCustomApp } from "@/lib/custom-apps";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { API_PLAN_MESSAGE, limitsOf } from "@/lib/plan";
import { requirePermission } from "@/lib/session";
import { checkWebhookUrl, WebhookUrlError } from "@/lib/webhooks/url-check";

export interface AppFormState {
  error?: string;
  saved?: boolean;
  /** Nur direkt nach dem Anlegen: das Geheimnis wird genau einmal angezeigt */
  created?: { id: string; clientId: string; secret: string };
}

async function readInput(form: FormData): Promise<CustomAppInput | { error: string }> {
  const input = readCustomApp(form);
  if ("error" in input) return input;
  const production = env.NODE_ENV === "production";
  const problem =
    (input.pageUrl && pageUrlProblem(input.pageUrl, env.APP_URL, production)) ||
    (input.blockUrl && pageUrlProblem(input.blockUrl, env.APP_URL, production, "Shop-Block"));
  if (problem) return { error: problem };
  if (!input.webhookUrl) return input;
  try {
    const url = await checkWebhookUrl(input.webhookUrl, {
      allowPrivate: env.NODE_ENV !== "production",
    });
    return { ...input, webhookUrl: url.toString() };
  } catch (error) {
    if (error instanceof WebhookUrlError) return { error: `Webhook-Adresse: ${error.message}` };
    throw error;
  }
}

/** Eigene App anlegen (ab Tarif Shop) */
export async function createCustomAppAction(
  _prev: AppFormState,
  form: FormData,
): Promise<AppFormState> {
  const { session, tenant } = await requirePermission("apikeys:write");
  if (!(await limitsOf(tenant.tenantId)).limits.api) return { error: API_PLAN_MESSAGE };
  const input = await readInput(form);
  if ("error" in input) return input;
  try {
    const created = await withTenant(db, tenant.tenantId, (tx) =>
      createCustomApp(tx, tenant.tenantId, session.user.id, input),
    );
    revalidatePath("/apps/eigene");
    return { created };
  } catch (error) {
    if (error instanceof CustomAppError) return { error: error.message };
    throw error;
  }
}

/** Angaben ändern – für verbundene Firmen gilt das erst nach neuer Zustimmung */
export async function updateCustomAppAction(
  _prev: AppFormState,
  form: FormData,
): Promise<AppFormState> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Ungültige App." };
  const input = await readInput(form);
  if ("error" in input) return input;
  try {
    await withTenant(db, tenant.tenantId, (tx) => updateCustomApp(tx, id.data, input));
  } catch (error) {
    if (error instanceof CustomAppError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/apps/eigene/${id.data}`);
  return { saved: true };
}

export interface SecretState {
  error?: string;
  secret?: string;
}

/** Neues Client-Geheimnis; das alte gilt sofort nicht mehr */
export async function rotateSecretAction(_prev: SecretState, form: FormData): Promise<SecretState> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Ungültige App." };
  try {
    return {
      secret: await withTenant(db, tenant.tenantId, (tx) => rotateCustomAppSecret(tx, id.data)),
    };
  } catch (error) {
    if (error instanceof CustomAppError) return { error: error.message };
    throw error;
  }
}

/** Eigene App löschen – beendet auch den Zugang bei der verbundenen Firma */
export async function deleteCustomAppAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await withTenant(db, tenant.tenantId, (tx) => deleteCustomApp(tx, id.data));
  revalidatePath("/apps/eigene");
  redirect("/apps/eigene");
}

const blockSchema = z.object({
  id: z.uuid(),
  position: z
    .string()
    .transform((v) => v || null)
    .refine((v) => v === null || isBlockPosition(v))
    .transform((v) => v as BlockPosition | null),
});

/** Platz des Blocks im Shop wählen oder ihn ausblenden (Sprint F3) */
export async function setBlockPositionAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apps:write");
  const input = blockSchema.safeParse({ id: form.get("id"), position: form.get("position") ?? "" });
  if (!input.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    setAppBlockPosition(tx, input.data.id, input.data.position),
  );
  revalidatePath("/apps");
}

/** Gespeicherte Blöcke der App neu holen */
export async function refreshBlocksAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apps:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await withTenant(db, tenant.tenantId, (tx) => refreshAppBlocks(tx, id.data));
  revalidatePath("/apps");
}

/** Verbundene App entfernen – der Zugang endet sofort */
export async function removeInstallationAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("apps:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    removeCustomAppInstallation(tx, tenant.tenantId, { id: id.data, userId: session.user.id }),
  );
  revalidatePath("/apps");
}
