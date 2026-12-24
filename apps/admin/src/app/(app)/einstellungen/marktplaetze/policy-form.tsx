"use client";

import { useActionState } from "react";
import type { EbayPolicies, MarketplaceSettings } from "@wawisys/db";
import { Alert, Button, Field } from "@wawisys/ui";
import { savePoliciesAction, type PolicyState } from "./actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

const KINDS = [
  { name: "fulfillmentPolicyId", key: "fulfillment", label: "Versand" },
  { name: "paymentPolicyId", key: "payment", label: "Zahlung" },
  { name: "returnPolicyId", key: "return", label: "Rücknahme" },
] as const;

/** Geschäftsrichtlinien von eBay wählen – sie gelten für jedes Angebot aus wawisys */
export function PolicyForm({
  policies,
  settings,
}: {
  policies: EbayPolicies;
  settings: MarketplaceSettings;
}) {
  const [state, action, pending] = useActionState<PolicyState, FormData>(savePoliciesAction, {});
  return (
    <form action={action} className="space-y-4 border-t border-border pt-4">
      <h3 className="font-medium">Richtlinien für Angebote</h3>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        {KINDS.map((kind) => (
          <Field key={kind.name} label={kind.label} htmlFor={kind.name}>
            <select
              id={kind.name}
              name={kind.name}
              required
              defaultValue={settings[kind.name] ?? ""}
              className={SELECT}
            >
              <option value="">Bitte wählen</option>
              {policies[kind.key].map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      <p className="text-sm text-muted">
        Versandkosten, Zahlung und Rückgabe legst du bei eBay unter „Geschäftsrichtlinien“ an. Neue
        Richtlinien erscheinen hier nach dem Neuladen.
      </p>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
