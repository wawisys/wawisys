"use client";

import { useActionState, useState } from "react";
import { Button, Input } from "@wawisys/ui";
import { saveSetAction, type SetState } from "./set-actions";

/* Set (Phase J) im Artikel: Schalter „ist ein Set“ und der Inhalt mit Mengen. */

const SELECT =
  "min-h-11 w-full min-w-0 rounded-control border border-border bg-surface px-3 py-2 text-base";

interface Props {
  productId: string;
  isSet: boolean;
  /** Bisheriger Inhalt */
  items: { variantId: string; quantity: number }[];
  /** Wählbare Artikel (keine Sets, Boxen, Artikel ohne Versand) */
  candidates: { variantId: string; title: string; sku: string }[];
  maxRows: number;
}

export function SetForm(props: Props) {
  const [state, action, pending] = useActionState<SetState, FormData>(saveSetAction, {});
  const [isSet, setIsSet] = useState(props.isSet);
  // Eine leere Zeile mehr als belegt, höchstens maxRows
  const [rows, setRows] = useState(Math.min(Math.max(props.items.length + 1, 3), props.maxRows));

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={props.productId} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="isSet"
          checked={isSet}
          onChange={(e) => setIsSet(e.target.checked)}
          className="size-5"
        />
        <span>
          <span className="block font-medium">Dieser Artikel ist ein Set</span>
          <span className="block text-muted">
            Eigener Preis, aber kein eigener Bestand: Lieferbar, solange alle Inhalte da sind;
            verkauft und storniert werden die Inhalte.
          </span>
        </span>
      </label>
      {isSet ? (
        <div className="space-y-2">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-[1fr_5rem] gap-2">
              <select
                name={`variant${i}`}
                aria-label={`Inhalt ${i + 1}`}
                defaultValue={props.items[i]?.variantId ?? ""}
                className={SELECT}
              >
                <option value="">–</option>
                {props.candidates.map((c) => (
                  <option key={c.variantId} value={c.variantId}>
                    {c.title} · {c.sku}
                  </option>
                ))}
              </select>
              <Input
                name={`quantity${i}`}
                aria-label={`Menge ${i + 1}`}
                inputMode="numeric"
                className="font-mono"
                defaultValue={String(props.items[i]?.quantity ?? 1)}
              />
            </div>
          ))}
          {rows < props.maxRows ? (
            <Button type="button" variant="ghost" onClick={() => setRows(rows + 1)}>
              Weitere Zeile
            </Button>
          ) : null}
          <p className="text-xs text-muted">Leere Zeilen werden übergangen.</p>
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : state.notice ? (
        <p role="status" className="text-sm text-success">
          {state.notice}
        </p>
      ) : null}
      {isSet || props.isSet ? (
        <Button type="submit" variant="secondary" disabled={pending}>
          {isSet ? "Set speichern" : "Kein Set mehr"}
        </Button>
      ) : null}
    </form>
  );
}
