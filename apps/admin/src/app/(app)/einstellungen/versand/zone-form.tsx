"use client";

import { useActionState } from "react";
import { formatPriceInput, SHIPPING_COUNTRIES } from "@wawisys/db/shipping";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveZoneAction } from "./actions";

interface Zone {
  id: string;
  name: string;
  countries: string[];
  price: number;
  freeFrom: number | null;
  deliveryTime: string;
  subscriptionPrice: number | null;
}

/**
 * Eine Zone bearbeiten oder (ohne `zone`) anlegen. `taken`: Länder anderer Zonen (ausgegraut).
 * `showSubscription`: Abos sind eingeschaltet – Feld für den Abo-Versand zeigen.
 */
export function ZoneForm({
  zone,
  taken,
  showSubscription = false,
}: {
  zone?: Zone;
  taken: string[];
  showSubscription?: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveZoneAction, {});
  const errors = state.fieldErrors ?? {};
  const prefix = zone?.id ?? "neu";
  return (
    <form action={action} className="space-y-4">
      {zone ? <input type="hidden" name="id" value={zone.id} /> : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={`${prefix}-name`} error={errors.name}>
          <Input
            id={`${prefix}-name`}
            name="name"
            defaultValue={zone?.name ?? ""}
            placeholder="z. B. EU"
            required
          />
        </Field>
        <Field label="Versandkosten €" htmlFor={`${prefix}-price`} error={errors.price}>
          <Input
            id={`${prefix}-price`}
            name="price"
            inputMode="decimal"
            className="font-mono"
            defaultValue={zone ? formatPriceInput(zone.price) : ""}
            placeholder="4,90"
            required
          />
        </Field>
        <Field
          label="Kostenlos ab €"
          htmlFor={`${prefix}-free`}
          error={errors.freeFrom}
          hint="Leer = nie kostenlos"
        >
          <Input
            id={`${prefix}-free`}
            name="freeFrom"
            inputMode="decimal"
            className="font-mono"
            defaultValue={zone?.freeFrom != null ? formatPriceInput(zone.freeFrom) : ""}
            placeholder="50"
          />
        </Field>
        <Field
          label="Lieferzeit"
          htmlFor={`${prefix}-delivery`}
          error={errors.deliveryTime}
          hint="Steht im Shop beim Artikel und unter Versand & Zahlung."
        >
          <Input
            id={`${prefix}-delivery`}
            name="deliveryTime"
            defaultValue={zone?.deliveryTime ?? "2–4 Werktage"}
            required
          />
        </Field>
        {showSubscription ? (
          <Field
            label="Versand im Abo €"
            htmlFor={`${prefix}-subscription`}
            error={errors.subscriptionPrice}
            hint="Je Abo-Lieferung, ohne Schwelle. Leer = wie oben."
          >
            <Input
              id={`${prefix}-subscription`}
              name="subscriptionPrice"
              inputMode="decimal"
              className="font-mono"
              defaultValue={
                zone?.subscriptionPrice != null ? formatPriceInput(zone.subscriptionPrice) : ""
              }
            />
          </Field>
        ) : zone?.subscriptionPrice != null ? (
          <input
            type="hidden"
            name="subscriptionPrice"
            value={formatPriceInput(zone.subscriptionPrice)}
          />
        ) : null}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Länder</legend>
        {errors.countries ? <p className="text-sm text-danger">{errors.countries}</p> : null}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
          {Object.entries(SHIPPING_COUNTRIES).map(([code, name]) => {
            const elsewhere = taken.includes(code);
            return (
              <label
                key={code}
                className={`flex min-h-10 items-center gap-2 text-sm ${elsewhere ? "text-muted" : ""}`}
              >
                <input
                  type="checkbox"
                  name="countries"
                  value={code}
                  defaultChecked={zone?.countries.includes(code)}
                  disabled={elsewhere}
                  className="size-5 accent-brand"
                />
                {name}
              </label>
            );
          })}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {zone ? "Zone speichern" : "Zone anlegen"}
      </Button>
    </form>
  );
}
