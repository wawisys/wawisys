"use client";

import { useState, useTransition } from "react";
import { Field, Input } from "@wawisys/ui";
import { setMinStockAction } from "../actions";

/** Mindestbestand, gespeichert beim Verlassen des Feldes. Leer = keine Warnung. */
export function MinStockInput({ variantId, value }: { variantId: string; value: number | null }) {
  const [saved, setSaved] = useState<"idle" | "ok" | "error">("idle");
  const [, startTransition] = useTransition();
  return (
    <Field
      label="Mindestbestand"
      htmlFor={`min-${variantId}`}
      hint={
        saved === "ok" ? "Gespeichert." : saved === "error" ? undefined : "Leer = keine Warnung"
      }
      error={saved === "error" ? "Nur ganze Zahlen ab 0." : undefined}
      className="sm:w-40"
    >
      <Input
        id={`min-${variantId}`}
        inputMode="numeric"
        defaultValue={value ?? ""}
        className="font-mono"
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next === String(value ?? "")) return;
          startTransition(async () =>
            setSaved((await setMinStockAction(variantId, next)) ? "ok" : "error"),
          );
        }}
      />
    </Field>
  );
}
