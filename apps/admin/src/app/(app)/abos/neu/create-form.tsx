"use client";

import { useActionState } from "react";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { createSubscriptionAction, type CreateState } from "../create-actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export function CreateForm({
  variants,
  countries,
  today,
}: {
  variants: {
    variantId: string;
    label: string;
    price: number;
    plans: { id: string; name: string }[];
  }[];
  countries: [string, string][];
  today: string;
}) {
  const [state, action, pending] = useActionState<CreateState, FormData>(
    createSubscriptionAction,
    {},
  );
  const v = state.values ?? {};
  const plans = [...new Map(variants.flatMap((x) => x.plans).map((p) => [p.id, p])).values()];
  return (
    <form action={action} className="space-y-5">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <fieldset className="space-y-3">
        <legend className="font-medium">Kunde</legend>
        <Field label="E-Mail" htmlFor="email">
          <Input id="email" name="email" type="email" defaultValue={v.email} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="name">
            <Input id="name" name="name" defaultValue={v.name} required />
          </Field>
          <Field label="Firma (optional)" htmlFor="company">
            <Input id="company" name="company" defaultValue={v.company} />
          </Field>
        </div>
        <Field label="Straße und Hausnummer" htmlFor="street">
          <Input id="street" name="street" defaultValue={v.street} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="PLZ" htmlFor="postalCode">
            <Input id="postalCode" name="postalCode" defaultValue={v.postalCode} required />
          </Field>
          <Field label="Ort" htmlFor="city">
            <Input id="city" name="city" defaultValue={v.city} required />
          </Field>
          <Field label="Land" htmlFor="country">
            <select id="country" name="country" defaultValue={v.country ?? "DE"} className={SELECT}>
              {countries.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="font-medium">Abo</legend>
        <Field label="Artikel" htmlFor="variantId">
          <select
            id="variantId"
            name="variantId"
            defaultValue={v.variantId}
            className={SELECT}
            required
          >
            {variants.map((x) => (
              <option key={x.variantId} value={x.variantId}>
                {x.label} – {formatPrice(x.price)} ({x.plans.map((p) => p.name).join(", ")})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Plan" htmlFor="planId">
            <select id="planId" name="planId" defaultValue={v.planId} className={SELECT} required>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Menge je Lieferung" htmlFor="quantity">
            <Input
              id="quantity"
              name="quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              defaultValue={v.quantity ?? "1"}
              required
            />
          </Field>
          <Field label="Erste Lieferung am" htmlFor="start">
            <Input
              id="start"
              name="start"
              type="date"
              min={today}
              defaultValue={v.start ?? today}
              required
            />
          </Field>
        </div>
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="font-medium">Bezahlung</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="payment"
            value="link"
            defaultChecked={(v.payment ?? "link") === "link"}
            className="size-5 accent-brand"
          />
          Kunde hinterlegt seine Zahlungsart per Link (Mail, 7 Tage gültig) – danach wird abgebucht
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="payment"
            value="invoice"
            defaultChecked={v.payment === "invoice"}
            className="size-5 accent-brand"
          />
          Rechnung je Lieferung (Vorkasse)
        </label>
        <p className="text-sm text-muted">
          Bis die Zahlungsart hinterlegt ist, kommt zu jeder Lieferung eine Rechnung.
        </p>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird angelegt …" : "Abo anlegen"}
      </Button>
    </form>
  );
}
