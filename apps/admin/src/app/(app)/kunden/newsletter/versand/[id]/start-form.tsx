"use client";

import { useActionState } from "react";
import { Button } from "@wawisys/ui";
import { startCampaignAction, type StartState } from "../actions";

/** Versand starten – nur mit ausdrücklicher Bestätigung */
export function StartForm({ id, recipients }: { id: string; recipients: number }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startCampaignAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input type="checkbox" name="bestaetigt" className="mt-1 size-5 shrink-0" />
        <span>
          Ich habe die Testmail geprüft und will den Newsletter jetzt an{" "}
          {recipients === 1 ? "eine angemeldete Adresse" : `${recipients} angemeldete Adressen`}{" "}
          senden. Danach lässt er sich nicht mehr ändern.
        </span>
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending || recipients === 0}>
        Jetzt senden
      </Button>
    </form>
  );
}
