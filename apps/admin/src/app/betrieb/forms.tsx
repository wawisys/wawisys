"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import type { FormState } from "../(auth)/actions";
import {
  blockTenantAction,
  blockUserAction,
  deleteTenantAction,
  deleteUserAction,
  setTenantPlanAction,
  unblockTenantAction,
  unblockUserAction,
} from "./actions";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

function ActionForm({
  action,
  id,
  label,
  variant = "secondary",
  children,
  ask,
}: {
  action: Action;
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  children?: React.ReactNode;
  ask?: string;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={run}
      className="space-y-3"
      onSubmit={(e) => {
        if (ask && !window.confirm(ask)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {children}
      <Button type="submit" variant={variant} disabled={pending}>
        {pending ? "Einen Moment …" : label}
      </Button>
    </form>
  );
}

function Reason({ id }: { id: string }) {
  return (
    <Field
      label="Grund"
      htmlFor={`reason-${id}`}
      hint="Steht im Protokoll und in der Mail an den Inhaber."
    >
      <Textarea id={`reason-${id}`} name="reason" rows={2} required minLength={3} maxLength={500} />
    </Field>
  );
}

export function BlockTenantForm({ id }: { id: string }) {
  return (
    <ActionForm action={blockTenantAction} id={id} label="Firma sperren" variant="danger">
      <Reason id={id} />
    </ActionForm>
  );
}

export function UnblockTenantForm({ id, name }: { id: string; name: string }) {
  return (
    <ActionForm
      action={unblockTenantAction}
      id={id}
      label="Sperre aufheben"
      ask={`Sperre von „${name}“ aufheben? Der Inhaber bekommt eine Mail.`}
    />
  );
}

export function TenantPlanForm({ id, internal }: { id: string; internal: boolean }) {
  return (
    <ActionForm
      action={setTenantPlanAction}
      id={id}
      label={internal ? "Wieder mit Abo führen" : "Als interne Firma führen"}
    >
      <input type="hidden" name="plan" value={internal ? "free" : "internal"} />
      <Field label="Grund" htmlFor={`plan-reason-${id}`} hint="Steht im Protokoll.">
        <Input
          id={`plan-reason-${id}`}
          name="reason"
          required
          minLength={3}
          maxLength={500}
          autoComplete="off"
        />
      </Field>
    </ActionForm>
  );
}

export function DeleteTenantForm({ id, name }: { id: string; name: string }) {
  return (
    <ActionForm
      action={deleteTenantAction}
      id={id}
      label="Firma endgültig löschen"
      variant="danger"
    >
      <Field label={`Zur Bestätigung „${name}“ eintippen`} htmlFor={`confirm-${id}`}>
        <Input id={`confirm-${id}`} name="confirm" autoComplete="off" required />
      </Field>
    </ActionForm>
  );
}

export function BlockUserForm({ id }: { id: string }) {
  return (
    <ActionForm action={blockUserAction} id={id} label="Person sperren" variant="danger">
      <Field label="Grund" htmlFor={`reason-${id}`} hint="Steht im Betreiber-Protokoll.">
        <Textarea
          id={`reason-${id}`}
          name="reason"
          rows={2}
          required
          minLength={3}
          maxLength={500}
        />
      </Field>
    </ActionForm>
  );
}

export function UnblockUserForm({ id, email }: { id: string; email: string }) {
  return (
    <ActionForm
      action={unblockUserAction}
      id={id}
      label="Sperre aufheben"
      ask={`Sperre von ${email} aufheben?`}
    />
  );
}

export function DeleteUserForm({ id, email }: { id: string; email: string }) {
  return (
    <ActionForm action={deleteUserAction} id={id} label="Person endgültig löschen" variant="danger">
      <Field label={`Zur Bestätigung „${email}“ eintippen`} htmlFor={`confirm-${id}`}>
        <Input id={`confirm-${id}`} name="confirm" autoComplete="off" required />
      </Field>
    </ActionForm>
  );
}
