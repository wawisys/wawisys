"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveMollieAction, type MollieState } from "./actions";

export function MollieForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState<MollieState, FormData>(saveMollieAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.methods ? (
        <Alert tone="success">
          Gespeichert.{" "}
          {state.methods.length > 0
            ? `Aktive Zahlarten bei Mollie: ${state.methods.join(", ")}.`
            : "Bei Mollie ist noch keine Zahlart aktiviert – das geht im Mollie-Dashboard unter Zahlungsmethoden."}
        </Alert>
      ) : null}
      <Field
        label={connected ? "Neuer API-Schlüssel" : "API-Schlüssel"}
        htmlFor="mollie-key"
        hint="Mollie-Dashboard → Entwickler → API-Schlüssel. test_… für Testbestellungen, live_… für echtes Geld."
      >
        <Input
          id="mollie-key"
          name="apiKey"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          placeholder="test_…"
          className="font-mono"
        />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird bei Mollie geprüft …" : "Prüfen und speichern"}
      </Button>
    </form>
  );
}
