"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { createWebhookAction, type CreateWebhookState } from "./actions";

export function CreateWebhookForm({ events }: { events: [string, string][] }) {
  const [state, action, pending] = useActionState<CreateWebhookState, FormData>(
    createWebhookAction,
    {},
  );
  return (
    <form action={action} className="space-y-4">
      <h2 className="font-medium">Neues Ziel</h2>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.secret ? (
        <Alert tone="success" className="space-y-2">
          <p>
            Angelegt. Kopiere das Geheimnis jetzt – es wird nur dieses eine Mal angezeigt. Damit
            prüft dein Empfänger die Signatur.
          </p>
          <code className="block break-all rounded-control bg-surface p-2 font-mono text-xs text-text">
            {state.secret}
          </code>
        </Alert>
      ) : null}
      <Field
        label="Adresse (https)"
        htmlFor="webhook-url"
        hint="Wir senden POST-Anfragen mit JSON an diese Adresse."
      >
        <Input
          id="webhook-url"
          name="url"
          type="url"
          required
          placeholder="https://example.com/wawisys"
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Ereignisse</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {events.map(([event, label]) => (
            <label key={event} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="events"
                value={event}
                defaultChecked
                className="size-5 accent-brand"
              />
              <span>
                {label} <span className="font-mono text-xs text-muted">{event}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Ziel anlegen
      </Button>
    </form>
  );
}
