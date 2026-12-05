"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { createAccountAction, joinAction, type JoinState } from "./actions";

export function JoinForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(joinAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <input type="hidden" name="token" value={token} />
      <Button type="submit" disabled={pending} className="w-full">
        Beitreten
      </Button>
    </form>
  );
}

export function CreateAccountForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(createAccountAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <input type="hidden" name="token" value={token} />
      <Field label="E-Mail-Adresse" htmlFor="join-email">
        <Input id="join-email" value={email} readOnly autoComplete="username" />
      </Field>
      <Field label="Dein Name" htmlFor="join-name">
        <Input id="join-name" name="name" required autoComplete="name" />
      </Field>
      <Field label="Passwort" htmlFor="join-password" hint="Mindestens 10 Zeichen">
        <Input
          id="join-password"
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
        />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        Konto anlegen und beitreten
      </Button>
    </form>
  );
}
