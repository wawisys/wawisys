"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import { decideRunAction, testRunAction, type AutomatState } from "./actions";

/* Kleine Formulare des KI Automaten mit Meldung */

function Message({ state }: { state: AutomatState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

export function TestRunForm() {
  const [state, action, pending] = useActionState(testRunAction, {});
  return (
    <form action={action} className="space-y-2">
      <Message state={state} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Bereitet vor …" : "Testlauf jetzt"}
      </Button>
    </form>
  );
}

export function DecisionForm({ runId, liveText }: { runId: string; liveText: string }) {
  const [state, action, pending] = useActionState(decideRunAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="runId" value={runId} />
      <Message state={state} />
      <p className="text-sm text-muted">{liveText}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" disabled={pending}>
          Freigeben
        </Button>
        <Button type="submit" name="decision" value="reject" variant="secondary" disabled={pending}>
          Ablehnen
        </Button>
      </div>
    </form>
  );
}
