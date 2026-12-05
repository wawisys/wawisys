"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import { testEventAction, type TestEventState } from "./actions";

/** „Test-Event senden“ – zeigt HTTP-Status und Antwort von OpenAI */
export function TestEventButton() {
  const [state, action, pending] = useActionState<TestEventState, FormData>(
    () => testEventAction(),
    {},
  );
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.status !== undefined ? (
        <Alert tone={state.ok ? "success" : "danger"}>
          <strong>Test-Event:</strong>{" "}
          {state.ok
            ? `erfolgreich (HTTP ${state.status})`
            : state.status
              ? `abgelehnt (HTTP ${state.status})`
              : "keine Verbindung"}
          {state.body ? (
            <code className="mt-1 block font-mono text-xs break-all">{state.body}</code>
          ) : null}
        </Alert>
      ) : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Wird gesendet …" : "Test-Event senden"}
      </Button>
    </form>
  );
}
