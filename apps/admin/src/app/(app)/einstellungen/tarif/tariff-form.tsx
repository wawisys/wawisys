"use client";

import { useActionState, useState } from "react";
import { Alert, Button, cn } from "@wawisys/ui";
import {
  changeKind,
  grossCents,
  netCents,
  PLANS,
  type Billing,
  type PlanId,
} from "@wawisys/db/plans";
import { startSubscriptionAction, type TariffState } from "./actions";

const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const euro = (cents: number) => EURO.format(cents / 100);

/** Laufendes Abo, wenn die Form einen Wechsel anbietet (T2) */
export interface CurrentPlan {
  plan: PlanId;
  billing: Billing;
  /** Gekündigt: derselbe Tarif setzt das Abo zum Laufzeitende fort */
  cancelled: boolean;
  /** Ende des bezahlten Zeitraums, formatiert */
  until: string | null;
}

/** Tarif und Takt wählen, dann weiter zu PayPal – neu oder als Wechsel */
export function TariffForm({
  plan,
  billing,
  current,
}: {
  plan: PlanId;
  billing: Billing;
  current?: CurrentPlan;
}) {
  const [state, action, pending] = useActionState<TariffState, FormData>(
    startSubscriptionAction,
    {},
  );
  const [chosenPlan, setPlan] = useState<PlanId>(plan);
  const [chosenBilling, setBilling] = useState<Billing>(billing);
  const per = chosenBilling === "yearly" ? "Jahr" : "Monat";
  const kind = current ? changeKind(current, { plan: chosenPlan, billing: chosenBilling }) : null;
  const unchanged = kind === "same" && !current?.cancelled;

  return (
    <form action={action} className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Abrechnung</legend>
        <div className="inline-flex rounded-full border border-border bg-surface p-1">
          {(["monthly", "yearly"] as const).map((value) => (
            <label
              key={value}
              className={cn(
                "flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-medium",
                chosenBilling === value ? "bg-brand text-brand-contrast" : "text-muted",
              )}
            >
              <input
                type="radio"
                name="billing"
                value={value}
                checked={chosenBilling === value}
                onChange={() => setBilling(value)}
                className="sr-only"
              />
              {value === "yearly" ? "Jährlich" : "Monatlich"}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Tarif</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {PLANS.map((p) => (
            <label
              key={p.id}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-card border bg-surface p-4",
                chosenPlan === p.id ? "border-brand ring-1 ring-brand" : "border-border",
              )}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="plan"
                  value={p.id}
                  checked={chosenPlan === p.id}
                  onChange={() => setPlan(p.id)}
                  className="size-4 accent-brand"
                />
                <b>{p.name}</b>
                <span className="text-sm text-muted">{p.tagline}</span>
              </span>
              <span className="font-mono text-lg">
                {euro(netCents(p.id, chosenBilling))}{" "}
                <span className="font-sans text-sm text-muted">netto / {per}</span>
              </span>
              <span className="text-xs text-muted">
                PayPal zieht {euro(grossCents(p.id, chosenBilling))} ein (inkl. 19 % USt)
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {current && kind ? (
        <p className="text-sm" aria-live="polite">
          {unchanged
            ? "Das ist dein aktueller Tarif."
            : kind === "upgrade"
              ? "Gilt sofort nach der Bestätigung bei PayPal. Den nicht genutzten Rest deines bisherigen Beitrags erstatten wir anteilig auf dein PayPal-Konto."
              : `Gilt ab ${current.until ?? "dem Ende des bezahlten Zeitraums"}. Bis dahin bleibt dein bisheriger Tarif; die erste Zahlung für den neuen ist an diesem Tag.`}
        </p>
      ) : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" disabled={pending || unchanged} className="w-full sm:w-auto">
        {pending
          ? "Weiter zu PayPal …"
          : current
            ? "Wechsel bei PayPal bestätigen"
            : "Mit PayPal abonnieren"}
      </Button>
      <p className="text-xs text-muted">
        Du bestätigst das Abo bei PayPal. Kündigen kannst du jederzeit hier oder in deinem
        PayPal-Konto – das Abo gilt dann bis zum Ende des bezahlten Zeitraums.
      </p>
    </form>
  );
}
