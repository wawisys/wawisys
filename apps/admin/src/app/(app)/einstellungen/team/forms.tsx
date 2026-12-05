"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import {
  changeRoleAction,
  inviteAction,
  removeMemberAction,
  type InviteState,
  type MemberState,
} from "./actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface RoleOption {
  value: string;
  label: string;
  description: string;
}

export function InviteForm({ roles }: { roles: RoleOption[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteAction, {});
  return (
    <form action={action} className="space-y-4">
      <h2 className="font-medium">Person einladen</h2>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <Field label="E-Mail-Adresse" htmlFor="invite-email">
        <Input id="invite-email" name="email" type="email" required autoComplete="off" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Rolle</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {roles.map((r, i) => (
            <label
              key={r.value}
              className="flex min-h-11 items-start gap-3 rounded-control border border-border p-3 text-sm has-checked:border-brand has-checked:bg-brand-soft"
            >
              <input
                type="radio"
                name="role"
                value={r.value}
                defaultChecked={i === 0}
                className="mt-0.5 size-5 accent-brand"
              />
              <span>
                <span className="block font-medium">{r.label}</span>
                <span className="block text-muted">{r.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Einladung schicken
      </Button>
    </form>
  );
}

export function MemberControls({
  userId,
  role,
  roles,
  name,
  self,
}: {
  userId: string;
  role: string;
  roles: RoleOption[];
  name: string;
  self: boolean;
}) {
  const [roleState, roleAction, rolePending] = useActionState<MemberState, FormData>(
    changeRoleAction,
    {},
  );
  const [removeState, removeAction, removePending] = useActionState<MemberState, FormData>(
    removeMemberAction,
    {},
  );
  const error = roleState.error ?? removeState.error;
  return (
    <div className="space-y-2">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <form action={roleAction} className="flex flex-1 gap-2">
          <input type="hidden" name="userId" value={userId} />
          <label className="sr-only" htmlFor={`role-${userId}`}>
            Rolle von {name}
          </label>
          <select id={`role-${userId}`} name="role" defaultValue={role} className={SELECT}>
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={rolePending}>
            Ändern
          </Button>
        </form>
        {self ? null : (
          <form action={removeAction}>
            <input type="hidden" name="userId" value={userId} />
            <ConfirmButton
              variant="secondary"
              disabled={removePending}
              className="text-danger"
              question={`${name} aus dem Team entfernen? Der Zugang endet sofort, auch über Claude.`}
            >
              Entfernen
            </ConfirmButton>
          </form>
        )}
      </div>
    </div>
  );
}
