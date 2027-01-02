"use server";

import { z } from "zod";
import { customAppPages, takeToken, withTenant } from "@wawisys/db";
import { signAppSession } from "@/lib/app-session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { limitsOf } from "@/lib/plan";
import { open } from "@/lib/secret-box";
import { requireTenant } from "@/lib/session";

/** Neuer Ausweis für die offene App-Seite; null = nicht (mehr) erlaubt */
export async function appSessionAction(installationId: string): Promise<string | null> {
  const { session, tenant } = await requireTenant();
  const id = z.uuid().safeParse(installationId);
  if (!id.success || takeToken(`app-session:${session.user.id}`, 60) !== true) return null;
  const [pages, { limits }] = await Promise.all([
    withTenant(db, tenant.tenantId, (tx) => customAppPages(tx, tenant.role)),
    limitsOf(tenant.tenantId),
  ]);
  const page = pages.find((p) => p.installationId === id.data);
  if (!page || !limits.api) return null;
  return signAppSession(
    open(
      page.sessionSecretEncrypted,
      "custom_app_installations.session_secret_encrypted",
      tenant.tenantId,
    ),
    {
      issuer: new URL(env.APP_URL).origin,
      clientId: page.clientId,
      subject: session.user.id,
      tenantId: tenant.tenantId,
      installationId: page.installationId,
    },
  );
}
