"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import { consentAction, type ConsentState } from "./actions";

export function ConsentForm({
  oauthQuery,
  tenants,
  unverified,
}: {
  oauthQuery: string;
  tenants: { id: string; name: string }[];
  unverified: boolean;
}) {
  const [state, action, pending] = useActionState<ConsentState, FormData>(consentAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="oauthQuery" value={oauthQuery} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {tenants.length > 1 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Für welche Firma?</legend>
          {tenants.map((t, i) => (
            <label key={t.id} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="radio"
                name="tenantId"
                value={t.id}
                defaultChecked={i === 0}
                className="size-5 accent-brand"
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      ) : (
        <input type="hidden" name="tenantId" value={tenants[0]?.id ?? ""} />
      )}
      {unverified ? (
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="confirmUnverified"
            value="yes"
            className="mt-0.5 size-5 accent-brand"
          />
          Ich kenne diese Anwendung und vertraue der Adresse oben.
        </label>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" name="accept" value="yes" disabled={pending} className="flex-1">
          Erlauben
        </Button>
        <Button
          type="submit"
          name="accept"
          value="no"
          variant="secondary"
          disabled={pending}
          className="flex-1"
        >
          Ablehnen
        </Button>
      </div>
    </form>
  );
}
