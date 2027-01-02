"use server";

import { redirect } from "next/navigation";
import {
  approveCustomApp,
  can,
  CustomAppError,
  findInstallableApp,
  listUserTenants,
  withTenant,
} from "@wawisys/db";
import { callbackUrl, readConnectRequest } from "@/lib/custom-apps";
import { db } from "@/lib/db";
import { API_PLAN_MESSAGE, limitsOf } from "@/lib/plan";
import { requireSession } from "@/lib/session";

export type ConnectState = { error?: string };

/**
 * Zustimmen oder ablehnen und zur App zurück. Prüft alles erneut: Anfrage, Mitgliedschaft und Recht
 * in der gewählten Firma, Tarif, und dass die Rechte noch die angezeigten sind.
 */
export async function connectAppAction(_: ConnectState, form: FormData): Promise<ConnectState> {
  const session = await requireSession();
  const request = readConnectRequest(
    Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string" && v !== "")),
  );
  if (!request) return { error: "Dieser Link ist ungültig." };
  const tenants = (await listUserTenants(db, session.user.id)).filter(
    (t) => !t.blocked && can(t.role, "apps:write"),
  );
  const accept = form.get("accept") === "yes";
  // Zum Ablehnen muss keine Firma gewählt sein
  const tenant =
    tenants.find((t) => t.tenantId === form.get("tenantId")) ?? (accept ? undefined : tenants[0]);
  if (!tenant) return { error: "Bitte eine Firma wählen." };
  const wrongUrl = { error: "Die Weiterleitungs-Adresse passt nicht zur App." };

  let target: string;
  if (!accept) {
    const app = await withTenant(db, tenant.tenantId, (tx) =>
      findInstallableApp(tx, request.client_id),
    );
    if (!app) return { error: "Diese App gibt es nicht mehr." };
    if (request.redirect_uri && request.redirect_uri !== app.redirectUrl) return wrongUrl;
    target = callbackUrl(app.redirectUrl, { error: "access_denied" }, request.state);
  } else {
    if (!(await limitsOf(tenant.tenantId)).limits.api) return { error: API_PLAN_MESSAGE };
    try {
      target = await withTenant(db, tenant.tenantId, async (tx) => {
        const { app, code } = await approveCustomApp(tx, tenant.tenantId, {
          clientId: request.client_id,
          userId: session.user.id,
          role: tenant.role,
          seenScopes: form.getAll("scopes").map(String),
          codeChallenge: request.code_challenge ?? null,
        });
        if (request.redirect_uri && request.redirect_uri !== app.redirectUrl)
          throw new CustomAppError(wrongUrl.error);
        return callbackUrl(app.redirectUrl, { code }, request.state);
      });
    } catch (error) {
      if (error instanceof CustomAppError) return { error: error.message };
      throw error;
    }
  }
  redirect(target);
}
