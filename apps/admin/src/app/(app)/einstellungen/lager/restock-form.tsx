"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveRestockAlertsAction } from "./actions";

/** Mail „Wieder da“ (Sprint C15) ein- und ausschalten */
export function RestockForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRestockAlertsAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="restockAlerts"
          // Nach dem Speichern den neuen Stand zeigen
          key={String(enabled)}
          defaultChecked={enabled}
          className="size-5 accent-brand"
        />
        An ausverkauften Artikeln anbieten
      </label>
      <Button type="submit" variant="primary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
