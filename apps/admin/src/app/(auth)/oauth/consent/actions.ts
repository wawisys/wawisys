"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { listUserTenants, setOAuthTenant, withTenant } from "@wawisys/db";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { consentClient, verifiedConsentQuery } from "@/lib/oauth";
import { requireSession } from "@/lib/session";

export type ConsentState = { error?: string };

const input = z.object({
  oauthQuery: z.string().min(1).max(8000),
  tenantId: z.uuid().optional(),
  accept: z.enum(["yes", "no"]),
  confirmUnverified: z.literal("yes").optional(),
});

const INVALID =
  "Diese Anfrage ist ungültig oder abgelaufen. Bitte die Verbindung in Claude neu starten.";

/**
 * Firmenwahl speichern, dann den Provider den Code ausstellen und zur App weiterleiten lassen
 * (bzw. die Ablehnung melden). Prüft serverseitig erneut: Signatur, App, Weiterleitung, die
 * Bestätigung bei unbekanntem Host und die Mitgliedschaft in der gewählten Firma.
 */
export async function consentAction(_: ConsentState, form: FormData): Promise<ConsentState> {
  const session = await requireSession();
  const parsed = input.safeParse({
    oauthQuery: form.get("oauthQuery"),
    tenantId: form.get("tenantId") || undefined,
    accept: form.get("accept"),
    confirmUnverified: form.get("confirmUnverified") || undefined,
  });
  if (!parsed.success) return { error: INVALID };
  const { oauthQuery, tenantId, accept, confirmUnverified } = parsed.data;
  const query = await verifiedConsentQuery(oauthQuery);
  const clientId = query?.get("client_id");
  if (!query || !clientId) return { error: INVALID };

  if (accept === "yes") {
    const client = await consentClient(query);
    if (!client) return { error: INVALID };
    if (client.trust.kind === "unknown" && confirmUnverified !== "yes") {
      return { error: "Bitte bestätige, dass du dieser Adresse vertraust." };
    }
    const tenants = await listUserTenants(db, session.user.id);
    const chosen =
      tenants.find((t) => t.tenantId === tenantId) ??
      (tenants.length === 1 ? tenants[0] : undefined);
    if (!chosen) return { error: "Bitte eine Firma wählen." };
    await withTenant(db, chosen.tenantId, (tx) =>
      setOAuthTenant(tx, { userId: session.user.id, clientId, tenantId: chosen.tenantId }),
    );
  }

  // Als echte Anfrage über den Auth-Handler: Beim Erlauben führt der Provider /oauth2/authorize
  // erneut aus und braucht dafür ein Request-Objekt
  const incoming = await headers();
  const res = await auth.handler(
    new Request(new URL("/api/auth/oauth2/consent", env.APP_URL), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: incoming.get("cookie") ?? "",
        origin: new URL(env.APP_URL).origin,
      },
      body: JSON.stringify({ accept: accept === "yes", oauth_query: oauthQuery }),
    }),
  );
  const data = (await res.json().catch(() => null)) as {
    redirect_uri?: string;
    url?: string;
  } | null;
  const target = data?.redirect_uri ?? data?.url;
  if (!res.ok || !target) {
    console.error("[oauth] Zustimmung fehlgeschlagen", { status: res.status });
    return { error: INVALID };
  }
  redirect(target);
}
