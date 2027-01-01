"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { setFixedTierAction, setPriceTierAction, type TierState } from "./price-tier-actions";

/* Staffelpreise (Sprint C14, C16): neue Stufe in Prozent oder als fester Preis je Variante */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

interface Props {
  productId: string;
  groups: { id: string; name: string; showNet: boolean }[];
  variants: { id: string; label: string }[];
}

export function PriceTierForm(props: Props) {
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  return (
    <div className="space-y-3">
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="sr-only">Art der Stufe</legend>
        {(
          [
            ["percent", "Rabatt in Prozent, alle Varianten"],
            ["fixed", "Fester Preis je Variante"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="tier-kind"
              checked={kind === value}
              onChange={() => setKind(value)}
              className="size-5 accent-brand"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <TierForm key={kind} kind={kind} {...props} />
    </div>
  );
}

function TierForm({ kind, productId, groups, variants }: Props & { kind: "percent" | "fixed" }) {
  const [state, action, pending] = useActionState<TierState, FormData>(
    kind === "fixed" ? setFixedTierAction : setPriceTierAction,
    {},
  );
  const [groupId, setGroupId] = useState("");
  const net = groups.find((g) => g.id === groupId)?.showNet ?? false;
  const single = variants.length === 1;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none sm:items-end">
        <Field label="Gilt für" htmlFor="tier-group">
          <select
            id="tier-group"
            name="groupId"
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            className={SELECT}
          >
            <option value="">Alle Kunden</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Gruppe „{g.name}“
              </option>
            ))}
          </select>
        </Field>
        {kind === "fixed" ? (
          single ? (
            <input type="hidden" name="variantId" value={variants[0]!.id} />
          ) : (
            <Field label="Variante" htmlFor="tier-variant">
              <select id="tier-variant" name="variantId" className={SELECT}>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Field>
          )
        ) : null}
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
        {kind === "fixed" ? (
          <Field label={net ? "Preis je Stück, netto" : "Preis je Stück"} htmlFor="tier-price">
            <Input id="tier-price" name="price" inputMode="decimal" required placeholder="8,50" />
          </Field>
        ) : (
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
        )}
        <Button type="submit" disabled={pending}>
          Stufe speichern
        </Button>
      </div>
    </form>
  );
}
