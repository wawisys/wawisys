"use client";

import { useActionState, useEffect } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { shipmentTrackingAction, shipPartialAction, type OrderActionState } from "../actions";

/*
 * Teillieferungen (Versand ausbauen): Teil einer Bestellung versenden und die Sendungsnummer einer
 * Teilsendung nachtragen.
 */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

export interface PartialLine {
  orderItemId: string;
  sku: string;
  title: string;
  /** noch offen */
  open: number;
  quantity: number;
}

function CarrierFields({
  idPrefix,
  carriers,
  carrier,
  trackingNumber,
}: {
  idPrefix: string;
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Versanddienst" htmlFor={`${idPrefix}-carrier`}>
        <select
          id={`${idPrefix}-carrier`}
          name="carrier"
          defaultValue={carrier ?? "dhl"}
          className={SELECT}
        >
          {carriers.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Sendungsnummer (optional)" htmlFor={`${idPrefix}-tracking`}>
        <Input
          id={`${idPrefix}-tracking`}
          name="trackingNumber"
          defaultValue={trackingNumber ?? ""}
          autoComplete="off"
          className="font-mono"
        />
      </Field>
    </div>
  );
}

/** Öffnet nach dem Versenden den Lieferschein, wenn der Shop das will (Einstellungen → Versand) */
export function useOpenAfterShip(state: OrderActionState, url: string | null) {
  useEffect(() => {
    if (state.message && url) window.open(url, "_blank", "noopener");
  }, [state, url]);
}

export function PartialShipForm({
  id,
  lines,
  carriers,
  carrier,
  trackingNumber,
  deliveryNoteUrl,
}: {
  id: string;
  lines: PartialLine[];
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
  /** gesetzt, wenn der Lieferschein nach dem Versenden aufgehen soll */
  deliveryNoteUrl: string | null;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    shipPartialAction,
    {},
  );
  useOpenAfterShip(state, deliveryNoteUrl);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <p className="text-sm text-muted">
        Trag ein, was in dieses Paket kommt. Die Rechnung geht mit der letzten Sendung raus.
      </p>
      <ul className="divide-y divide-border rounded-control border border-border">
        {lines.map((l) => (
          <li key={l.orderItemId} className="flex items-center justify-between gap-3 p-3 text-sm">
            <label htmlFor={`qty-${l.orderItemId}`} className="min-w-0">
              <span className="block">{l.title}</span>
              <span className="block text-xs text-muted">
                {l.sku ? <span className="font-mono">{l.sku}</span> : null}
                {l.sku ? " · " : ""}
                {l.open} von {l.quantity} offen
              </span>
            </label>
            <Input
              id={`qty-${l.orderItemId}`}
              name={`qty:${l.orderItemId}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={l.open}
              step={1}
              defaultValue={l.open}
              className="w-20 text-right tabular-nums"
            />
          </li>
        ))}
      </ul>
      <CarrierFields
        idPrefix="partial"
        carriers={carriers}
        carrier={carrier}
        trackingNumber={trackingNumber}
      />
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Diese Mengen versenden"}
      </Button>
    </form>
  );
}

export function ShipmentTrackingForm({
  id,
  shipmentId,
  carriers,
  carrier,
  trackingNumber,
}: {
  id: string;
  shipmentId: string;
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    shipmentTrackingAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="shipmentId" value={shipmentId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <CarrierFields
        idPrefix={`s-${shipmentId}`}
        carriers={carriers}
        carrier={carrier}
        trackingNumber={trackingNumber}
      />
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        Sendungsnummer speichern
      </Button>
    </form>
  );
}
