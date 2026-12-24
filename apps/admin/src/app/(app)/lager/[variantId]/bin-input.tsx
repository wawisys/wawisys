"use client";

import { useState, useTransition } from "react";
import { Field, Input } from "@wawisys/ui";
import { setBinAction } from "../actions";

/** Lagerplatz (M1) je Lager, gespeichert beim Verlassen des Feldes. Leer = keiner. */
export function BinInput({
  variantId,
  warehouseId,
  label,
  value,
  disabled,
}: {
  variantId: string;
  warehouseId: string;
  label: string;
  value: string | null;
  disabled: boolean;
}) {
  const [saved, setSaved] = useState<"idle" | "ok" | "error">("idle");
  const [, startTransition] = useTransition();
  const id = `bin-${warehouseId}`;
  return (
    <Field
      label={label}
      htmlFor={id}
      hint={saved === "ok" ? "Gespeichert." : saved === "error" ? undefined : "z. B. A-03-2"}
      error={saved === "error" ? "Höchstens 40 Zeichen." : undefined}
    >
      <Input
        id={id}
        maxLength={40}
        autoComplete="off"
        disabled={disabled}
        defaultValue={value ?? ""}
        className="font-mono"
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next === (value ?? "")) return;
          startTransition(async () =>
            setSaved((await setBinAction(variantId, warehouseId, next)) ? "ok" : "error"),
          );
        }}
      />
    </Field>
  );
}
