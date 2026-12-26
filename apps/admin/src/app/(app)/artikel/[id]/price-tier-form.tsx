"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { setPriceTierAction, type TierState } from "./price-tier-actions";

/* Staffelpreise (Sprint C14): neue Stufe für alle oder eine Kundengruppe */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export function PriceTierForm({
  productId,
  groups,
}: {
  productId: string;
  groups: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<TierState, FormData>(setPriceTierAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
        <Field label="Gilt für" htmlFor="tier-group">
          <select id="tier-group" name="groupId" defaultValue="" className={SELECT}>
            <option value="">Alle Kunden</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Gruppe „{g.name}“
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ab Stück" htmlFor="tier-quantity">
          <Input
            id="tier-quantity"
            name="minQuantity"
            type="number"
            inputMode="numeric"
            min={2}
            max={9999}
            required
            placeholder="10"
          />
        </Field>
        <Field label="Rabatt in %" htmlFor="tier-percent">
          <Input
            id="tier-percent"
            name="percent"
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            required
            placeholder="5"
          />
        </Field>
        <Button type="submit" disabled={pending}>
          Stufe speichern
        </Button>
      </div>
    </form>
  );
}
