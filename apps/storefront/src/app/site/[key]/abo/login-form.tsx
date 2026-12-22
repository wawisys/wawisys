"use client";

import { useActionState } from "react";
import { requestLinkAction, type LinkState } from "./actions";

/** `next`: Rückweg nach der Anmeldung (S8), schon geprüft */
export function LoginForm({ next = null }: { next?: string | null }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(requestLinkAction, {});
  if (state.sent) {
    return (
      <section role="status" className="space-y-2 rounded-card border-2 border-brand p-4">
        <h2 className="font-display text-xl font-semibold">Schau in dein Postfach</h2>
        <p>
          {next === "/kasse" ? (
            <>
              Wenn <strong>{state.email}</strong> für Kauf auf Rechnung freigeschaltet ist, ist ein
              Anmeldelink unterwegs.
            </>
          ) : (
            <>
              Wenn es zu <strong>{state.email}</strong> ein Abo gibt, ist ein Anmeldelink unterwegs.
            </>
          )}{" "}
          Er gilt 30 Minuten und nur einmal.
        </p>
      </section>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="weiter" value={next} /> : null}
      <label className="block space-y-1 text-sm">
        <span>{next === "/kasse" ? "E-Mail-Adresse" : "E-Mail-Adresse deines Abos"}</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email ?? ""}
          aria-invalid={state.error ? true : undefined}
          className="min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base aria-invalid:border-danger"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="shop-button min-h-12 w-full rounded-button font-medium disabled:opacity-60"
      >
        {pending ? "Einen Moment …" : "Anmeldelink schicken"}
      </button>
    </form>
  );
}
