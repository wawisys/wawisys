"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { requestMagicLink, signInWithPassword, type FormState } from "../actions";

/** Passwort oder Anmeldelink – beide Wege auf einer Seite, umschaltbar. `next`: Ziel danach. */
export function LoginForms({ next = "/" }: { next?: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [pwState, pwAction, pwPending] = useActionState<FormState, FormData>(
    signInWithPassword,
    {},
  );
  const [linkState, linkAction, linkPending] = useActionState<FormState, FormData>(
    requestMagicLink,
    {},
  );

  if (mode === "link") {
    return (
      <form action={linkAction} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        {linkState.error ? <Alert tone="danger">{linkState.error}</Alert> : null}
        {linkState.notice ? <Alert tone="success">{linkState.notice}</Alert> : null}
        <Field label="E-Mail-Adresse" htmlFor="link-email">
          <Input
            id="link-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={linkState.values?.email}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={linkPending}>
          Anmeldelink schicken
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => setMode("password")}>
          Mit Passwort anmelden
        </Button>
      </form>
    );
  }

  return (
    <form action={pwAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {pwState.error ? <Alert tone="danger">{pwState.error}</Alert> : null}
      <Field label="E-Mail-Adresse" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={pwState.values?.email}
        />
      </Field>
      <Field label="Passwort" htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <p className="-mt-2 text-right text-sm">
        <Link
          href="/passwort-vergessen"
          className="inline-flex min-h-11 items-center font-medium text-brand underline-offset-4 hover:underline"
        >
          Passwort vergessen?
        </Link>
      </p>
      <Button type="submit" className="w-full" disabled={pwPending}>
        Anmelden
      </Button>
      <Button variant="ghost" className="w-full" onClick={() => setMode("link")}>
        Stattdessen Anmeldelink per E-Mail
      </Button>
    </form>
  );
}
