"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { changePasswordAction, type PasswordFormState } from "./actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<PasswordFormState, FormData>(
    changePasswordAction,
    {},
  );
  return (
    // key: nach Erfolg leere Felder
    <form key={state.notice ?? "form"} action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <Field label="Aktuelles Passwort" htmlFor="current">
        <Input
          id="current"
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Field label="Neues Passwort (mindestens 10 Zeichen)" htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          maxLength={128}
          required
        />
      </Field>
      <Field label="Neues Passwort wiederholen" htmlFor="confirm">
        <Input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={10}
          maxLength={128}
          required
        />
      </Field>
      <Button type="submit" className="w-full sm:w-auto" disabled={pending}>
        Passwort ändern
      </Button>
    </form>
  );
}
