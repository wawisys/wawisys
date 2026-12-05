import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Executor, Tx } from "../client.js";
import { assertCanAddUser } from "./limits.js";
import type { Role } from "../roles.js";
import { invitations, memberships, oauthTenant, teamEvents, user } from "../schema/index.js";

/* Team und Rollen (Sprint C7). Alle Funktionen außer den beiden Link-Funktionen erwarten withTenant. */

export class TeamError extends Error {}

export interface Member {
  userId: string;
  email: string;
  name: string;
  role: Role;
  since: Date;
}

export async function listMembers(tx: Tx): Promise<Member[]> {
  return tx
    .select({
      userId: memberships.userId,
      email: user.email,
      name: user.name,
      role: memberships.role,
      since: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .orderBy(memberships.createdAt);
}

export type Invitation = typeof invitations.$inferSelect;

/** Offene Einladungen (nicht angenommen, nicht zurückgezogen), neueste zuerst */
export async function listInvitations(tx: Tx): Promise<Invitation[]> {
  return tx
    .select()
    .from(invitations)
    .where(and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
    .orderBy(desc(invitations.createdAt));
}

async function event(
  tx: Tx,
  tenantId: string,
  input: { action: string; actorId: string | null; targetEmail: string; role?: Role | null },
) {
  await tx.insert(teamEvents).values({ tenantId, ...input, role: input.role ?? null });
}

/**
 * Einladung anlegen. Eine offene Einladung an dieselbe Adresse wird ersetzt (neuer Link); wer
 * schon zum Team gehört, wird nicht eingeladen. Den Link (Klartext) erzeugt der Aufrufer.
 */
export async function createInvitation(
  tx: Tx,
  tenantId: string,
  input: { email: string; role: Role; invitedBy: string; tokenHash: string; expiresAt: Date },
): Promise<Invitation> {
  const email = input.email.trim().toLowerCase();
  const [member] = await tx
    .select({ id: memberships.userId })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(sql`lower(${user.email}) = ${email}`);
  if (member) throw new TeamError("Diese Person gehört schon zum Team.");
  await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(invitations.email, email),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
      ),
    );
  // Grenze des Tarifs (T2): nach dem Ersetzen zählen, eine neue Einladung an dieselbe Adresse geht
  await assertCanAddUser(tx);
  const [row] = await tx
    .insert(invitations)
    .values({
      tenantId,
      email,
      role: input.role,
      tokenHash: input.tokenHash,
      invitedBy: input.invitedBy,
      expiresAt: input.expiresAt,
    })
    .returning();
  await event(tx, tenantId, {
    action: "invited",
    actorId: input.invitedBy,
    targetEmail: email,
    role: input.role,
  });
  return row!;
}

export async function revokeInvitation(
  tx: Tx,
  tenantId: string,
  id: string,
  actorId: string,
): Promise<boolean> {
  const [row] = await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(invitations.id, id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)),
    )
    .returning();
  if (!row) return false;
  await event(tx, tenantId, {
    action: "invitation_revoked",
    actorId,
    targetEmail: row.email,
    role: row.role,
  });
  return true;
}

async function ownerCount(tx: Tx): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(memberships)
    .where(eq(memberships.role, "owner"));
  return row?.n ?? 0;
}

async function memberOf(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ role: memberships.role, email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.userId, userId));
  return row ?? null;
}

/** Rolle ändern; der letzte Inhaber bleibt Inhaber */
export async function changeRole(
  tx: Tx,
  tenantId: string,
  input: { userId: string; role: Role; actorId: string },
): Promise<void> {
  const member = await memberOf(tx, input.userId);
  if (!member) throw new TeamError("Diese Person gehört nicht zum Team.");
  if (member.role === input.role) return;
  if (member.role === "owner" && (await ownerCount(tx)) <= 1) {
    throw new TeamError(
      "Der letzte Inhaber kann nicht herabgestuft werden – zuerst jemand anderen zum Inhaber machen.",
    );
  }
  await tx
    .update(memberships)
    .set({ role: input.role })
    .where(eq(memberships.userId, input.userId));
  await event(tx, tenantId, {
    action: "role_changed",
    actorId: input.actorId,
    targetEmail: member.email,
    role: input.role,
  });
}

/**
 * Aus dem Team entfernen. Der Zugang endet sofort: Sitzungen sehen die Firma nicht mehr, und die
 * Claude-Verbindungen dieser Person für diese Firma werden gelöscht.
 */
export async function removeMember(
  tx: Tx,
  tenantId: string,
  input: { userId: string; actorId: string },
): Promise<void> {
  const member = await memberOf(tx, input.userId);
  if (!member) throw new TeamError("Diese Person gehört nicht zum Team.");
  if (member.role === "owner" && (await ownerCount(tx)) <= 1) {
    throw new TeamError("Der letzte Inhaber kann nicht entfernt werden.");
  }
  await tx.delete(memberships).where(eq(memberships.userId, input.userId));
  await tx.delete(oauthTenant).where(eq(oauthTenant.userId, input.userId));
  await event(tx, tenantId, {
    action: "removed",
    actorId: input.actorId,
    targetEmail: member.email,
    role: member.role,
  });
}

export type TeamEvent = typeof teamEvents.$inferSelect & { actorEmail: string | null };

export async function listTeamEvents(tx: Tx, limit = 50): Promise<TeamEvent[]> {
  return tx
    .select({
      id: teamEvents.id,
      tenantId: teamEvents.tenantId,
      action: teamEvents.action,
      actorId: teamEvents.actorId,
      targetEmail: teamEvents.targetEmail,
      role: teamEvents.role,
      createdAt: teamEvents.createdAt,
      actorEmail: user.email,
    })
    .from(teamEvents)
    .leftJoin(user, eq(user.id, teamEvents.actorId))
    .orderBy(desc(teamEvents.createdAt))
    .limit(limit);
}

// ---------------------------------------------------------------- Einladungs-Link (über Firmengrenzen)

export interface InvitationLookup {
  id: string;
  tenantId: string;
  tenantName: string;
  email: string;
  role: Role;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
}

export async function invitationByToken(
  db: Executor,
  tokenHash: string,
): Promise<InvitationLookup | null> {
  const rows = await db.execute<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    email: string;
    role: Role;
    expires_at: string;
    accepted_at: string | null;
    revoked_at: string | null;
  }>(sql`select * from invitation_by_token(${tokenHash})`);
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    tenantId: r.tenant_id,
    tenantName: r.tenant_name,
    email: r.email,
    role: r.role,
    expiresAt: new Date(r.expires_at),
    acceptedAt: r.accepted_at ? new Date(r.accepted_at) : null,
    revokedAt: r.revoked_at ? new Date(r.revoked_at) : null,
  };
}

export type AcceptStatus = "ok" | "missing" | "used" | "revoked" | "expired" | "email";

export async function acceptInvitation(
  db: Executor,
  tokenHash: string,
  userId: string,
): Promise<{ status: AcceptStatus; tenantId: string | null }> {
  const rows = await db.execute<{ status: AcceptStatus; tenant_id: string | null }>(
    sql`select * from accept_invitation(${tokenHash}, ${userId})`,
  );
  return { status: rows[0]?.status ?? "missing", tenantId: rows[0]?.tenant_id ?? null };
}
