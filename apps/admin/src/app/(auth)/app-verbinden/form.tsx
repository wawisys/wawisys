"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { ConnectRequest } from "@/lib/custom-apps";
import { connectAppAction, type ConnectState } from "./actions";

export function ConnectForm({
  request,
  scopes,
  tenants,
}: {
  request: ConnectRequest;
  scopes: string[];
  tenants: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(connectAppAction, {});
  return (
    <form action={action} className="space-y-4">
      {Object.entries(request).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {scopes.map((s) => (
        <input key={s} type="hidden" name="scopes" value={s} />
      ))}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {tenants.length > 1 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Für welche Firma?</legend>
          {tenants.map((t) => (
            <label key={t.id} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="radio"
                name="tenantId"
                value={t.id}
                required
                className="size-5 accent-brand"
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <p className="text-sm">
            Firma: <strong>{tenants[0]!.name}</strong>
          </p>
          <input type="hidden" name="tenantId" value={tenants[0]!.id} />
        </>
      )}
      <div className="flex gap-2">
        <Button type="submit" name="accept" value="yes" disabled={pending} className="flex-1">
          Verbinden
        </Button>
        <Button
          type="submit"
          name="accept"
          value="no"
          variant="secondary"
          formNoValidate
          disabled={pending}
          className="flex-1"
        >
          Ablehnen
        </Button>
      </div>
    </form>
  );
}
