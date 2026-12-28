"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import { setIndexingAction, setLiveAction, type LiveState } from "./actions";

export function LiveForm({ live, ready }: { live: boolean; ready: boolean }) {
  const [state, action, pending] = useActionState<LiveState, FormData>(setLiveAction, {});
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        const question = live
          ? "Shop schließen? Besucher sehen wieder die Vorschau, Bestellungen sind nur noch Testbestellungen."
          : "Shop jetzt eröffnen? Ab dann sind Bestellungen echt und verbindlich.";
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="live" value={live ? "false" : "true"} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button
        type="submit"
        variant={live ? "secondary" : "primary"}
        disabled={pending || (!live && !ready)}
        className="w-full sm:w-auto"
      >
        {live ? "Shop schließen (Vorschau)" : "Shop eröffnen"}
      </Button>
    </form>
  );
}

export function IndexingForm({ indexing }: { indexing: boolean }) {
  const [state, action, pending] = useActionState<LiveState, FormData>(setIndexingAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="indexing" value={indexing ? "false" : "true"} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {indexing ? "Aufnahme ausschalten (noindex)" : "Aufnahme einschalten"}
      </Button>
    </form>
  );
}
