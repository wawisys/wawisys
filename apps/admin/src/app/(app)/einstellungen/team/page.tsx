import type { Metadata } from "next";
import {
  countUsers,
  listInvitations,
  listMembers,
  listTeamEvents,
  ROLE_KEYS,
  ROLES,
  tenantLimits,
  withTenant,
  type Role,
} from "@wawisys/db";
import { Badge, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { isExpired } from "@/lib/team";
import { revokeInvitationAction } from "./actions";
import { InviteForm, MemberControls, type RoleOption } from "./forms";
import { PlanNotice } from "@/components/plan-notice";

export const metadata: Metadata = { title: "Team" };

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

const ACTIONS: Record<string, string> = {
  invited: "eingeladen",
  invitation_revoked: "Einladung zurückgezogen",
  joined: "beigetreten",
  role_changed: "Rolle geändert",
  removed: "entfernt",
};

function roleLabel(role: string | null): string {
  return role && role in ROLES ? ROLES[role as Role].label : "";
}

export default async function TeamPage() {
  const context = await requirePermission("team:write");
  const { session, tenant } = context;
  const { members, invitations, events, plan, users } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      members: await listMembers(tx),
      invitations: await listInvitations(tx),
      events: await listTeamEvents(tx, 30),
      plan: await tenantLimits(tx),
      users: await countUsers(tx),
    }),
  );
  const full = users >= plan.limits.users;
  const roles: RoleOption[] = ROLE_KEYS.map((r) => ({
    value: r,
    label: ROLES[r].label,
    description: ROLES[r].description,
  }));
  // Eingeladen wird meist für eine Aufgabe; Inhaber steht deshalb am Ende
  const inviteRoles = [...roles.filter((r) => r.value !== "owner"), roles[0]!];

  return (
    <>
      <PageHeader title="Team" />
      <div className="space-y-6">
        {full ? (
          <PlanNotice canChange={allowed(context, "billing:write")}>
            {plan.limits.users === 1
              ? "In deinem Tarif gibt es nur einen Nutzer. Ab dem Tarif Shop kannst du dein Team einladen."
              : `Dein Tarif umfasst ${plan.limits.users} Nutzer (offene Einladungen zählen mit) – mehr gibt es im Tarif Team.`}
          </PlanNotice>
        ) : null}
        <p className="text-sm text-muted">
          Wer im Team ist, sieht und tut nur, was die Rolle erlaubt – im Admin und über Claude.
          Entfernen sperrt den Zugang sofort.
        </p>

        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {members.map((m) => (
              <li key={m.userId} className="space-y-2 px-4 py-3">
                <p>
                  <span className="font-medium">{m.name}</span>
                  {m.userId === session.user.id ? (
                    <Badge tone="brand" className="ml-2">
                      du
                    </Badge>
                  ) : null}
                  <span className="block text-sm text-muted">
                    {m.email} · {roleLabel(m.role)} · seit {dateFormat.format(m.since)}
                  </span>
                </p>
                <MemberControls
                  userId={m.userId}
                  role={m.role}
                  roles={roles}
                  name={m.name}
                  self={m.userId === session.user.id}
                />
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <InviteForm roles={inviteRoles} />
        </Card>

        {invitations.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-medium">Offene Einladungen</h2>
            <ul className="divide-y divide-border">
              {invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-sm">
                    <span className="font-medium">{i.email}</span>
                    <span className="text-muted">
                      {" "}
                      · {roleLabel(i.role)} ·{" "}
                      {isExpired(i.expiresAt)
                        ? "abgelaufen"
                        : `gilt bis ${dateFormat.format(i.expiresAt)}`}
                    </span>
                  </span>
                  <form action={revokeInvitationAction}>
                    <input type="hidden" name="id" value={i.id} />
                    <ConfirmButton
                      variant="secondary"
                      question={`Einladung an ${i.email} zurückziehen? Der Link funktioniert dann nicht mehr.`}
                    >
                      Zurückziehen
                    </ConfirmButton>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {events.length > 0 ? (
          <Card className="space-y-2">
            <h2 className="font-medium">Verlauf</h2>
            <ul className="space-y-1 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="text-muted">{dateFormat.format(e.createdAt)}</span> ·{" "}
                  {e.targetEmail} {ACTIONS[e.action] ?? e.action}
                  {e.role ? ` (${roleLabel(e.role)})` : ""}
                  {e.actorEmail && e.action !== "joined" ? (
                    <span className="text-muted"> – von {e.actorEmail}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
