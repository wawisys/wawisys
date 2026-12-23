"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import { createReturnAction, refundReturnAction, type OrderActionState } from "../actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface ReturnLine {
  id: string;
  title: string;
  /** Noch zurückgebbar (Stück) und höchstens noch erstattbar (Cent) */
  quantity: number;
  amount: string;
  /** Ohne Lagerbuchung möglich (gelöschte Variante, Gebühr) */
  stocked: boolean;
}

/**
 * Rücksendung erfassen (C8): Menge je Position, zurück ins Lager oder nicht, Grund, Versand.
 * Mit `mayRefund` gibt es „gleich erstatten“ – sonst erstattet später Inhaber oder Verwaltung.
 */
export function ReturnForm({
  orderId,
  lines,
  shippingLeft,
  reasons,
  mayRefund,
  refundHint,
}: {
  orderId: string;
  lines: ReturnLine[];
  shippingLeft: string | null;
  reasons: [string, string][];
  mayRefund: boolean;
  refundHint: string;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    createReturnAction,
    {},
  );
  return (
    <form
      action={action}
      className="space-y-4"
      onSubmit={(event) => {
        const form = event.currentTarget;
        const now =
          mayRefund && (form.elements.namedItem("refundNow") as HTMLInputElement)?.checked;
        if (
          !window.confirm(
            now ? `Rücksendung erfassen und erstatten? ${refundHint}` : "Rücksendung erfassen?",
          )
        )
          event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={orderId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <ul className="divide-y divide-border rounded-control border border-border">
        {lines.map((line) => (
          <li key={line.id} className="grid gap-3 p-3 sm:grid-cols-[1fr_7rem_12rem] sm:items-end">
            <div className="text-sm">
              <p className="font-medium">{line.title}</p>
              <p className="text-muted">
                noch {line.quantity} Stück · bis {line.amount}
              </p>
            </div>
            <Field label="Menge zurück" htmlFor={`qty-${line.id}`}>
              <Input
                id={`qty-${line.id}`}
                name={`qty-${line.id}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={line.quantity}
                defaultValue={0}
              />
            </Field>
            {line.stocked ? (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`restock-${line.id}`}
                  defaultChecked
                  className="size-5 shrink-0 accent-brand"
                />
                Zurück ins Lager
              </label>
            ) : (
              <p className="text-sm text-muted">Ohne Lagerbuchung</p>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Grund" htmlFor="return-reason">
          <select id="return-reason" name="reason" defaultValue="withdrawal" className={SELECT}>
            {reasons.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {shippingLeft ? (
          <Field
            label="Versand erstatten (€, optional)"
            htmlFor="return-shipping"
            hint={`Höchstens ${shippingLeft}. Beim Widerruf der ganzen Bestellung ist der Versand mit zu erstatten.`}
          >
            <Input
              id="return-shipping"
              name="shipping"
              inputMode="decimal"
              placeholder="0,00"
              autoComplete="off"
            />
          </Field>
        ) : null}
      </div>
      <Field label="Notiz (optional)" htmlFor="return-note">
        <Textarea id="return-note" name="note" rows={2} maxLength={1000} />
      </Field>
      {mayRefund ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="refundNow" defaultChecked className="size-5 accent-brand" />
          Gleich erstatten und Gutschrift erstellen
        </label>
      ) : (
        <p className="text-sm text-muted">
          Die Erstattung übernimmt danach Inhaber oder Verwaltung.
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird erfasst …" : "Rücksendung erfassen"}
      </Button>
    </form>
  );
}

export function RefundReturnForm({
  orderId,
  returnId,
  question,
}: {
  orderId: string;
  returnId: string;
  question: string;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    refundReturnAction,
    {},
  );
  return (
    <form
      action={action}
      className="space-y-2"
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="returnId" value={returnId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird erstattet …" : "Jetzt erstatten"}
      </Button>
    </form>
  );
}
