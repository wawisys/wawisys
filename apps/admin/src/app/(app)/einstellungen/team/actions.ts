"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  changeRole,
  createInvitation,
  isRole,
  removeMember,
  revokeInvitation,
  LimitError,
  TeamError,
  withTenant,
  type Role,
} from "@wawisys/db";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { generateInvitationToken, INVITATION_DAYS, sendInvitationMail } from "@/lib/team";

export interface InviteState {
  error?: string;
  notice?: string;
}

const PATH = "/einstellungen/team";
const role = z
  .string()
  .refine(isRole, "Bitte eine Rolle wählen.")
  .transform((r) => r as Role);

const inviteSchema = z.object({
  email: z
    .email("Bitte eine gültige E-Mail-Adresse eingeben.")
    .max(254)
    .transform((v) => v.toLowerCase()),
  role,
});

export async function inviteAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  const { session, tenant } = await requirePermission("team:write");
  const parsed = inviteSchema.safeParse({ email: form.get("email"), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { token, hash } = generateInvitationToken();
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      createInvitation(tx, tenant.tenantId, {
        email: parsed.data.email,
        role: parsed.data.role,
        invitedBy: session.user.id,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      }),
    );
  } catch (error) {
    if (error instanceof TeamError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  await sendInvitationMail({
    to: parsed.data.email,
    token,
    tenantName: tenant.name,
    role: parsed.data.role,
    invitedBy: session.user.name || session.user.email,
  });
  revalidatePath(PATH);
  return { notice: `Einladung an ${parsed.data.email} verschickt.` };
}

export interface MemberState {
  error?: string;
}

export async function changeRoleAction(_prev: MemberState, form: FormData): Promise<MemberState> {
  const { session, tenant } = await requirePermission("team:write");
  const parsed = z
    .object({ userId: z.string().min(1), role })
    .safeParse({ userId: form.get("userId"), role: form.get("role") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      changeRole(tx, tenant.tenantId, { ...parsed.data, actorId: session.user.id }),
    );
  } catch (error) {
    if (error instanceof TeamError) return { error: error.message };
    throw error;
  }
  revalidatePath(PATH);
  return {};
}

export async function removeMemberAction(_prev: MemberState, form: FormData): Promise<MemberState> {
  const { session, tenant } = await requirePermission("team:write");
  const userId = String(form.get("userId") ?? "");
  if (!userId) return {};
  if (userId === session.user.id) {
    return { error: "Dich selbst kannst du nicht entfernen – das macht ein anderer Inhaber." };
  }
  try {
    await withTenant(db, tenant.tenantId, (tx) =>
      removeMember(tx, tenant.tenantId, { userId, actorId: session.user.id }),
    );
  } catch (error) {
    if (error instanceof TeamError) return { error: error.message };
    throw error;
  }
  revalidatePath(PATH);
  return {};
}

export async function revokeInvitationAction(form: FormData): Promise<void> {
  const { session, tenant } = await requirePermission("team:write");
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  await withTenant(db, tenant.tenantId, (tx) =>
    revokeInvitation(tx, tenant.tenantId, id.data, session.user.id),
  );
  revalidatePath(PATH);
}
