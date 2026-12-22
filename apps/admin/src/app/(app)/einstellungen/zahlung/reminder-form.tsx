"use client";

import { useActionState } from "react";
import type { ReminderSettings } from "@wawisys/db";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveRemindersAction, type ReminderState } from "./actions";

/** Zahlungserinnerungen bei Vorkasse (Phase O): an/aus und die drei Fristen */
export function ReminderForm({ settings }: { settings: ReminderSettings }) {
  const [state, action, pending] = useActionState<ReminderState, FormData>(saveRemindersAction, {});
  return (
    <form action={action} className="space-y-4 border-t border-border pt-4">
      <h3 className="font-medium">Zahlungserinnerungen</h3>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={settings.enabled}
          className="size-5 accent-brand"
        />
        Offene Vorkasse-Bestellungen automatisch per Mail erinnern
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Erinnerung nach" htmlFor="firstDays" hint="Tagen ab der Bestellung">
          <Input
            id="firstDays"
            name="firstDays"
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            required
            defaultValue={settings.firstDays}
          />
        </Field>
        <Field label="Letzte Erinnerung nach" htmlFor="secondDays" hint="Tagen; leer = keine">
          <Input
            id="secondDays"
            name="secondDays"
            type="number"
            inputMode="numeric"
            min={2}
            max={90}
            defaultValue={settings.secondDays ?? ""}
          />
        </Field>
        <Field label="Stornieren nach" htmlFor="cancelDays" hint="Tagen; leer = nie">
          <Input
            id="cancelDays"
            name="cancelDays"
            type="number"
            inputMode="numeric"
            min={2}
            max={120}
            defaultValue={settings.cancelDays ?? ""}
          />
        </Field>
      </div>
      <p className="text-sm text-muted">
        Die Mails enthalten Betrag, Bankverbindung und Verwendungszweck. Die letzte nennt den Tag,
        an dem storniert wird; dann geht der Bestand zurück, und du bekommst einen Hinweis.
        Abo-Verlängerungen im Rechnungsmodus haben ihre eigene Erinnerung (Einstellungen → Abos).
        Einzelne Bestellungen erinnerst du jederzeit in der Bestellung.
      </p>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
