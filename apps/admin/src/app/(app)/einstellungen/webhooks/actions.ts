"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  enqueuePing,
  isWebhookEvent,
  listWebhookEndpoints,
  setWebhookActive,
  withTenant,
} from "@wawisys/db";
import { env } from "@/lib/env";
import { seal } from "@/lib/secret-box";
import { requirePermission } from "@/lib/session";
import { newWebhookSecret } from "@/lib/webhooks/sign";
import { checkWebhookUrl, WebhookUrlError } from "@/lib/webhooks/url-check";
import { db } from "@/lib/db";
import { API_PLAN_MESSAGE, limitsOf } from "@/lib/plan";

export interface CreateWebhookState {
  error?: string;
  /** Klartext-Geheimnis – genau einmal angezeigt */
  secret?: string;
}

const MAX_ENDPOINTS = 10;

export async function createWebhookAction(
  _prev: CreateWebhookState,
  form: FormData,
): Promise<CreateWebhookState> {
  const { tenant } = await requirePermission("apikeys:write");
  if (!(await limitsOf(tenant.tenantId)).limits.api) return { error: API_PLAN_MESSAGE };
  const events = form.getAll("events").map(String).filter(isWebhookEvent);
  if (events.length === 0) return { error: "Mindestens ein Ereignis wählen." };
  let url: URL;
  try {
    url = await checkWebhookUrl(String(form.get("url") ?? "").trim(), {
      allowPrivate: env.NODE_ENV !== "production",
    });
  } catch (error) {
    if (error instanceof WebhookUrlError) return { error: error.message };
    throw error;
  }
  const secret = newWebhookSecret();
  const created = await withTenant(db, tenant.tenantId, async (tx) => {
    if ((await listWebhookEndpoints(tx)).length >= MAX_ENDPOINTS) return false;
    await createWebhookEndpoint(tx, tenant.tenantId, {
      url: url.toString(),
      events,
      secretEncrypted: seal(secret, "webhook_endpoints.secret_encrypted", tenant.tenantId),
    });
    return true;
  });
  if (!created) return { error: `Höchstens ${MAX_ENDPOINTS} Ziele.` };
  revalidatePath("/einstellungen/webhooks");
  return { secret };
}

const idSchema = z.uuid();

export async function toggleWebhookAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    setWebhookActive(tx, id.data, form.get("active") === "true"),
  );
  revalidatePath("/einstellungen/webhooks");
}

export async function deleteWebhookAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => deleteWebhookEndpoint(tx, id.data));
  revalidatePath("/einstellungen/webhooks");
}

export async function pingWebhookAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) => enqueuePing(tx, tenant.tenantId, id.data));
  revalidatePath("/einstellungen/webhooks");
}
