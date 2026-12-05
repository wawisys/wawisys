"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  and,
  eq,
  generateApiKey,
  isApiScope,
  isNull,
  revokeOAuthConnection,
  schema,
  scopesWithinRole,
  withTenant,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { API_PLAN_MESSAGE, limitsOf } from "@/lib/plan";

export interface CreateKeyState {
  error?: string;
  /** Klartext – wird genau einmal angezeigt und nirgends gespeichert */
  key?: string;
}

const createSchema = z.object({
  name: z.string().trim().min(2, "Bitte einen Namen angeben, z. B. „Shopify-Import“.").max(80),
  scopes: z.array(z.string().refine(isApiScope)).min(1, "Mindestens eine Berechtigung wählen."),
});

export async function createApiKey(_prev: CreateKeyState, form: FormData): Promise<CreateKeyState> {
  const { session, tenant } = await requirePermission("apikeys:write");
  if (!(await limitsOf(tenant.tenantId)).limits.api) return { error: API_PLAN_MESSAGE };
  const parsed = createSchema.safeParse({ name: form.get("name"), scopes: form.getAll("scopes") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  // Nie mehr Rechte als die eigene Rolle (findApiKeyByHash prüft das bei jeder Anfrage erneut)
  if (scopesWithinRole(parsed.data.scopes, tenant.role).length !== parsed.data.scopes.length) {
    return { error: "Du kannst nur Berechtigungen vergeben, die du selbst hast." };
  }

  const { key, hash, prefix } = generateApiKey();
  await withTenant(db, tenant.tenantId, (tx) =>
    tx.insert(schema.apiKeys).values({
      tenantId: tenant.tenantId,
      name: parsed.data.name,
      prefix,
      hash,
      scopes: parsed.data.scopes,
      createdBy: session.user.id,
    }),
  );
  revalidatePath("/einstellungen/api-schluessel");
  return { key };
}

export async function revokeApiKey(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  // RLS beschränkt das Update ohnehin auf den eigenen Tenant
  await withTenant(db, tenant.tenantId, (tx) =>
    tx
      .update(schema.apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.apiKeys.id, id.data), isNull(schema.apiKeys.revokedAt))),
  );
  revalidatePath("/einstellungen/api-schluessel");
}

/** Verbindung einer OAuth-App (z. B. Claude in claude.ai) trennen – Tokens werden ungültig */
export async function revokeConnectionAction(form: FormData): Promise<void> {
  const { tenant } = await requirePermission("apikeys:write");
  const clientId = String(form.get("clientId") ?? "");
  const userId = String(form.get("userId") ?? "");
  if (!clientId || !userId) return;
  await withTenant(db, tenant.tenantId, (tx) => revokeOAuthConnection(tx, { clientId, userId }));
  revalidatePath("/einstellungen/api-schluessel");
}
