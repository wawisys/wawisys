"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { disassembleAction, produceAction, type ProductionState } from "./production-actions";

/*
 * Fertigung im Lagerjournal eines vorproduzierten Sets: Rezept mit Bestand je Lager, Formular
 * „Fertigen“ (bei Chargenpflicht mit Charge und MHD, vorbefüllt) und die letzten Fertigungen mit
 * „Zerlegen“.
 */

export interface WarehousePreview {
  warehouseId: string;
  name: string;
  possible: number;
  recipe: { variantId: string; title: string; sku: string; quantity: number; available: number }[];
  /** Frühestes MHD der Inhalte als TT.MM.JJJJ, sonst "" */
  earliestBestBefore: string;
  suggestedBatch: string;
}

export interface ProductionListRow {
  id: string;
  kind: "assemble" | "disassemble";
  quantity: number;
  remaining: number;
  /** z. B. „28.12.2026, 14:10 · Len · Hauptlager · Charge F261228, MHD 15.01.2027“ */
  meta: string;
}

function Message({ state }: { state: ProductionState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved)
    return (
      <>
        <Alert tone="success">{state.saved}</Alert>
        {state.notice ? <Alert tone="info">{state.notice}</Alert> : null}
      </>
    );
  return null;
}

export function ProductionForm({
  variantId,
  previews,
  batchTracked,
  disabled,
}: {
  variantId: string;
  previews: WarehousePreview[];
  batchTracked: boolean;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<ProductionState, FormData>(produceAction, {});
  const [warehouseId, setWarehouseId] = useState(previews[0]?.warehouseId ?? "");
  const preview = previews.find((p) => p.warehouseId === warehouseId) ?? previews[0];
  if (!preview) return null;
  const multi = previews.length > 1;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="variantId" value={variantId} />
      <Message state={state} />
      {preview.recipe.length === 0 ? (
        <p className="text-sm text-muted">
          Noch kein Rezept – den Inhalt am Artikel unter „Set (Stückliste)“ eintragen.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border text-sm" aria-label="Rezept je Stück">
            {preview.recipe.map((r) => (
              <li key={r.variantId} className="flex min-h-11 items-center gap-3 py-2">
                <span className="w-12 shrink-0 text-right font-mono">{r.quantity} ×</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.title} <span className="font-mono text-muted">{r.sku}</span>
                </span>
                <span className={r.available < r.quantity ? "text-danger" : "text-muted"}>
                  {r.available} da
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm" data-possible={preview.possible}>
            Reicht für <span className="font-mono font-semibold">{preview.possible}</span> Stück
            {multi ? ` in „${preview.name}“` : ""}.
          </p>
          {disabled ? null : (
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <Field label="Menge" htmlFor="production-quantity">
                <Input
                  id="production-quantity"
                  name="quantity"
                  inputMode="numeric"
                  autoComplete="off"
                  defaultValue="1"
                  className="font-mono"
                />
              </Field>
              {multi ? (
                <Field label="Lager" htmlFor="production-warehouse">
                  <select
                    id="production-warehouse"
                    name="warehouseId"
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
                  >
                    {previews.map((p) => (
                      <option key={p.warehouseId} value={p.warehouseId}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <input type="hidden" name="warehouseId" value={preview.warehouseId} />
              )}
              {batchTracked ? (
                <>
                  <Field label="Charge der Fertigware" htmlFor="production-batch">
                    <Input
                      key={`batch-${preview.warehouseId}`}
                      id="production-batch"
                      name="batchNumber"
                      autoComplete="off"
                      defaultValue={preview.suggestedBatch}
                      className="font-mono"
                    />
                  </Field>
                  <Field
                    label="MHD der Fertigware"
                    htmlFor="production-best-before"
                    hint={
                      preview.earliestBestBefore
                        ? "Vorschlag: das früheste MHD der Inhalte"
                        : "Kein Inhalt mit MHD – bitte selbst festlegen"
                    }
                  >
                    <Input
                      key={`mhd-${preview.warehouseId}`}
                      id="production-best-before"
                      name="bestBefore"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="31.12.2027"
                      defaultValue={preview.earliestBestBefore}
                    />
                  </Field>
                </>
              ) : null}
              <div className="sm:col-span-2">
                <Button type="submit" disabled={pending || preview.possible === 0}>
                  Fertigen
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </form>
  );
}

function DisassembleForm({ row }: { row: ProductionListRow }) {
  const [state, action, pending] = useActionState<ProductionState, FormData>(disassembleAction, {});
  return (
    <details className="w-full">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-brand">
        Zerlegen
      </summary>
      <form action={action} className="space-y-3 pb-2">
        <input type="hidden" name="productionId" value={row.id} />
        <Message state={state} />
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field
            label="Stück zerlegen"
            htmlFor={`disassemble-${row.id}`}
            hint={`Höchstens ${row.remaining} – die Inhalte gehen in ihre Chargen zurück.`}
          >
            <Input
              id={`disassemble-${row.id}`}
              name="quantity"
              inputMode="numeric"
              autoComplete="off"
              defaultValue="1"
              className="font-mono"
            />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            Zerlegen
          </Button>
        </div>
      </form>
    </details>
  );
}

export function ProductionList({
  rows,
  disabled,
}: {
  rows: ProductionListRow[];
  disabled: boolean;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">Noch nichts gefertigt.</p>;
  return (
    <ul className="divide-y divide-border" aria-label="Letzte Fertigungen">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span
            className={`w-14 shrink-0 text-right font-mono font-semibold ${row.kind === "assemble" ? "text-success" : "text-danger"}`}
          >
            {row.kind === "assemble" ? `+${row.quantity}` : `−${row.quantity}`}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {row.kind === "assemble" ? "Gefertigt" : "Zerlegt"}
              {row.kind === "assemble" && row.remaining < row.quantity ? (
                <span className="font-normal text-muted">
                  {" "}
                  · davon {row.quantity - row.remaining} zerlegt
                </span>
              ) : null}
            </p>
            <p className="truncate text-sm text-muted">{row.meta}</p>
          </div>
          {!disabled && row.kind === "assemble" && row.remaining > 0 ? (
            <DisassembleForm row={row} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
