"use client";

import { useActionState } from "react";
import type { DeliveryNoteSettings } from "@wawisys/db";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveDeliveryNoteAction } from "./actions";

/** Lieferschein (Versand ausbauen): Anhang der Versandmail und Öffnen nach dem Versenden */
export function DeliveryNoteForm({ settings }: { settings: DeliveryNoteSettings }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDeliveryNoteAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="inMail"
          defaultChecked={settings.inMail}
          className="size-5 accent-brand"
        />
        Lieferschein an die Versandmail hängen (auch bei jeder Teillieferung)
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="afterShip"
          defaultChecked={settings.afterShip}
          className="size-5 accent-brand"
        />
        Lieferschein nach dem Versenden öffnen, zum Drucken
      </label>
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
