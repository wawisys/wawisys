"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import { acceptInvitation, invitationByToken, type AcceptStatus } from "@wawisys/db";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isUniqueViolation } from "@/lib/signup";
import { hashInvitationToken, isInvitationToken, selectTenant } from "@/lib/team";

export interface JoinState {
  error?: string;
}

const MESSAGES: Record<Exclude<AcceptStatus, "ok">, string> = {
  missing: "Diese Einladung gibt es nicht.",
  used: "Diese Einladung wurde schon angenommen.",
  revoked: "Diese Einladung wurde zurückgezogen.",
  expired: "Diese Einladung ist abgelaufen – bitte um eine neue.",
  email: "Diese Einladung gilt für eine andere E-Mail-Adresse.",
};

async function join(token: string, userId: string): Promise<JoinState> {
  const result = await acceptInvitation(db, hashInvitationToken(token), userId);
  if (result.status !== "ok" || !result.tenantId) {
    return { error: MESSAGES[result.status as Exclude<AcceptStatus, "ok">] };
  }
  await selectTenant(result.tenantId);
  redirect("/");
}

/** Mit dem angemeldeten Konto beitreten (Adresse muss passen, prüft accept_invitation) */
export async function joinAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  const token = String(form.get("token") ?? "");
  const session = await getSession();
  if (!session || !isInvitationToken(token)) return { error: MESSAGES.missing };
  return join(token, session.user.id);
}

const accountSchema = z.object({
  name: z.string().trim().min(2, "Bitte deinen Namen angeben.").max(80),
  password: z.string().min(10, "Mindestens 10 Zeichen.").max(128),
});

/**
 * Konto für die eingeladene Adresse anlegen und beitreten. Die Adresse gilt als bestätigt: Den
 * Link gibt es nur in der Mail an genau diese Adresse.
 */
export async function createAccountAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  const token = String(form.get("token") ?? "");
  if (!isInvitationToken(token)) return { error: MESSAGES.missing };
  const parsed = accountSchema.safeParse({
    name: form.get("name"),
    password: form.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const invitation = await invitationByToken(db, hashInvitationToken(token));
  if (!invitation) return { error: MESSAGES.missing };
  if (invitation.acceptedAt) return { error: MESSAGES.used };
  if (invitation.revokedAt) return { error: MESSAGES.revoked };
  if (invitation.expiresAt.getTime() <= Date.now()) return { error: MESSAGES.expired };

  const ctx = await auth.$context;
  try {
    const user = await ctx.internalAdapter.createUser(
      { email: invitation.email, name: parsed.data.name, emailVerified: true },
      { method: "email-password" },
    );
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await ctx.password.hash(parsed.data.password),
    });
    const joined = await acceptInvitation(db, hashInvitationToken(token), user.id);
    if (joined.status !== "ok" || !joined.tenantId) {
      return { error: MESSAGES[joined.status as Exclude<AcceptStatus, "ok">] };
    }
    await selectTenant(joined.tenantId);
  } catch (error) {
    if (isUniqueViolation(error) || isAPIError(error)) {
      return { error: "Zu dieser Adresse gibt es schon ein Konto – bitte anmelden." };
    }
    throw error;
  }
  await auth.api.signInEmail({
    body: { email: invitation.email, password: parsed.data.password },
    headers: await headers(),
  });
  redirect("/");
}
