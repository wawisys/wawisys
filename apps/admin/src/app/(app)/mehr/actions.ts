"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { listUserTenants } from "@wawisys/db";
import { db } from "@/lib/db";
import { requireSession, TENANT_COOKIE } from "@/lib/session";

/** Aktiven Tenant wechseln – nur in einen, in dem das Konto Mitglied ist. */
export async function switchTenant(form: FormData): Promise<void> {
  const session = await requireSession();
  const wanted = String(form.get("tenantId") ?? "");
  const tenants = await listUserTenants(db, session.user.id);
  if (tenants.some((t) => t.tenantId === wanted)) {
    (await cookies()).set(TENANT_COOKIE, wanted, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect("/");
}
