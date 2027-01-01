"use client";

import { useActionState } from "react";
import type { MarketplaceChannel } from "@wawisys/db";
import { Alert, Button } from "@wawisys/ui";
import { saveMarketplaceSalesAction, type PolicyState } from "./actions";

/** Befristete Rabatte aus dem Shop an den Marktplatz übertragen (Sprint N12) – von Haus aus aus */
export function SalesForm({
  channel,
  label,
  enabled,
}: {
  channel: MarketplaceChannel;
  label: string;
  enabled: boolean;
}) {
  const [state, action, pending] = useActionState<PolicyState, FormData>(
    saveMarketplaceSalesAction,
    {},
  );
  return (
    <form action={action} className="space-y-3 border-t border-border pt-4">
      <h3 className="font-medium">Befristete Rabatte</h3>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <input type="hidden" name="channel" value={channel} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="sales"
          defaultChecked={enabled}
          key={String(enabled)}
          className="size-5 accent-brand"
        />
        Befristete Rabatte auch zu {label} übertragen
      </label>
      <p className="text-sm text-muted">
        Solange ein Rabatt läuft, gilt er auch bei {label}, danach wieder der normale Preis –
        jeweils mit dem nächsten Abgleich, also bis zu fünf Minuten später. Hat ein Angebot einen
        eigenen Preis, sinkt dieser um denselben Prozentsatz. {label} zeigt nur den neuen Preis,
        keinen Streichpreis.
      </p>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Wird gespeichert …" : `Für ${label} übernehmen`}
      </Button>
    </form>
  );
}
