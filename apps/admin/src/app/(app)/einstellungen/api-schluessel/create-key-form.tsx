"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { createApiKey, type CreateKeyState } from "./actions";

export function CreateKeyForm({ scopes, mcpUrl }: { scopes: [string, string][]; mcpUrl: string }) {
  const [state, action, pending] = useActionState<CreateKeyState, FormData>(createApiKey, {});

  return (
    <form action={action} className="space-y-4">
      <h2 className="font-medium">Neuer Schlüssel</h2>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.key ? (
        <Alert tone="success" className="space-y-2">
          <p>Kopiere den Schlüssel jetzt – er wird nur dieses eine Mal angezeigt.</p>
          <code className="block break-all rounded-control bg-surface p-2 font-mono text-xs text-text">
            {state.key}
          </code>
          <p>Für Claude Code (im Terminal):</p>
          <code className="block break-all rounded-control bg-surface p-2 font-mono text-xs text-text">
            {`claude mcp add --transport http wawisys ${mcpUrl} --header "Authorization: Bearer ${state.key}"`}
          </code>
        </Alert>
      ) : null}
      <Field label="Name" htmlFor="key-name">
        <Input id="key-name" name="name" required placeholder="z. B. Shopify-Import" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Berechtigungen</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {scopes.map(([scope, label]) => (
            <label key={scope} className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" name="scopes" value={scope} className="size-5 accent-brand" />
              <span>
                {label} <span className="font-mono text-xs text-muted">{scope}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Schlüssel erstellen
      </Button>
    </form>
  );
}
