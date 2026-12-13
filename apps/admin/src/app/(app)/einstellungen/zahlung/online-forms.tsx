"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { savePaypalAction, saveStripeAction, type OnlineState } from "./actions";

export function PaypalForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState<OnlineState, FormData>(savePaypalAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <Collapsible connected={connected}>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Umgebung</legend>
          <div className="flex flex-wrap gap-x-6">
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="mode" value="test" defaultChecked className="size-5" />
              Sandbox (Testbestellungen)
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="mode" value="live" className="size-5" />
              Live (echtes Geld)
            </label>
          </div>
        </fieldset>
        <Field
          label={connected ? "Neue Client-ID" : "Client-ID"}
          htmlFor="paypal-client"
          hint="developer.paypal.com → Apps & Credentials → deine App (REST API). Sandbox und Live haben eigene Zugangsdaten."
        >
          <Input
            id="paypal-client"
            name="clientId"
            autoComplete="off"
            spellCheck={false}
            required
            className="font-mono"
          />
        </Field>
        <Field label="Secret" htmlFor="paypal-secret">
          <Input
            id="paypal-secret"
            name="secret"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            className="font-mono"
          />
        </Field>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Wird bei PayPal geprüft …" : "Prüfen und speichern"}
        </Button>
      </Collapsible>
    </form>
  );
}

export function StripeForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState<OnlineState, FormData>(saveStripeAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <Collapsible connected={connected}>
        <Field
          label={connected ? "Neuer Secret Key" : "Secret Key"}
          htmlFor="stripe-key"
          hint="Stripe-Dashboard → Entwickler → API-Schlüssel. sk_test_… für Testbestellungen, sk_live_… für echtes Geld (auch eingeschränkte Schlüssel rk_… mit Schreibrecht für Checkout und Erstattungen)."
        >
          <Input
            id="stripe-key"
            name="apiKey"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            placeholder="sk_test_…"
            className="font-mono"
          />
        </Field>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Wird bei Stripe geprüft …" : "Prüfen und speichern"}
        </Button>
      </Collapsible>
    </form>
  );
}

/** Verbunden: Felder zum Ersetzen eingeklappt; Meldungen stehen davor und bleiben sichtbar */
function Collapsible({ connected, children }: { connected: boolean; children: React.ReactNode }) {
  if (!connected) return <div className="space-y-4">{children}</div>;
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-text">
        Zugangsdaten ersetzen
      </summary>
      <div className="mt-2 space-y-4">{children}</div>
    </details>
  );
}
