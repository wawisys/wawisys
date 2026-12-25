"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import {
  cancelAction,
  createInvoiceAction,
  dunningAction,
  invoicePaidAction,
  remindPaymentAction,
  shipAction,
  type OrderActionState,
} from "../actions";
import { useOpenAfterShip } from "./shipment-forms";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export function ShipForm({
  id,
  carriers,
  carrier,
  trackingNumber,
  shipped,
  deliveryNoteUrl = null,
}: {
  id: string;
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
  shipped: boolean;
  /** gesetzt, wenn der Lieferschein nach dem Versenden aufgehen soll (Einstellungen → Versand) */
  deliveryNoteUrl?: string | null;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(shipAction, {});
  useOpenAfterShip(state, shipped ? null : deliveryNoteUrl);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Versanddienst" htmlFor="carrier">
          <select id="carrier" name="carrier" defaultValue={carrier ?? "dhl"} className={SELECT}>
            {carriers.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sendungsnummer (optional)" htmlFor="trackingNumber">
          <Input
            id="trackingNumber"
            name="trackingNumber"
            defaultValue={trackingNumber ?? ""}
            autoComplete="off"
            className="font-mono"
          />
        </Field>
      </div>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {shipped ? "Sendungsnummer speichern" : "Als versendet markieren"}
      </Button>
    </form>
  );
}

export function CancelForm({ id, question }: { id: string; question: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(cancelAction, {});
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird storniert …" : "Bestellung stornieren"}
      </Button>
    </form>
  );
}

export function CreateInvoiceForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    createInvoiceAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird erstellt …" : "Rechnung erstellen"}
      </Button>
    </form>
  );
}

export function RemindPaymentForm({ id, question }: { id: string; question: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    remindPaymentAction,
    {},
  );
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gesendet …" : "Zahlungserinnerung senden"}
      </Button>
    </form>
  );
}

/** Kauf auf Rechnung (O2): Zahlungseingang mit Datum */
export function InvoicePaidForm({
  id,
  today,
  question,
}: {
  id: string;
  /** YYYY-MM-DD, Berliner Tag */
  today: string;
  question: string;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    invoicePaidAction,
    {},
  );
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Eingegangen am" htmlFor={`paidOn-${id}`}>
          <Input id={`paidOn-${id}`} name="paidOn" type="date" max={today} defaultValue={today} />
        </Field>
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Wird gebucht …" : "Zahlung eingegangen"}
        </Button>
      </div>
    </form>
  );
}

/** Mahnung von Hand (O2): nächste Stufe */
export function DunningForm({
  id,
  label,
  question,
}: {
  id: string;
  /** Name der nächsten Stufe, z. B. „1. Mahnung“ */
  label: string;
  question: string;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(dunningAction, {});
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gesendet …" : `${label} senden`}
      </Button>
    </form>
  );
}
