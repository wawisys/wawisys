"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { setBatchTrackedAction, setBestBeforeAction, type BatchFormState } from "./actions";

/* Chargen und MHD (Phase M2): kleine Formulare für Lager und Charge */

function Message({ state }: { state: BatchFormState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

export function BatchTrackedForm({
  productId,
  tracked,
  disabled,
}: {
  productId: string;
  tracked: boolean;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(
    setBatchTrackedAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      <Message state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 flex-1 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="tracked"
            defaultChecked={tracked}
            disabled={disabled}
            className="size-5 accent-brand"
          />
          Chargenpflicht – Wareneingang nur mit Charge und MHD (z. B. Lebensmittel, Kosmetik)
        </label>
        {disabled ? null : (
          <Button type="submit" variant="secondary" disabled={pending}>
            Speichern
          </Button>
        )}
      </div>
    </form>
  );
}

export function BestBeforeForm({ batchId, value }: { batchId: string; value: string }) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(
    setBestBeforeAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="batchId" value={batchId} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="MHD korrigieren" htmlFor="best-before" hint="Leer = ohne MHD">
          <Input
            id="best-before"
            name="bestBefore"
            inputMode="numeric"
            autoComplete="off"
            placeholder="31.12.2027"
            defaultValue={value}
          />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          MHD speichern
        </Button>
      </div>
    </form>
  );
}
