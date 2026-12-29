"use client";

import { useActionState, useEffect, useState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { shipmentTrackingAction, shipPartialAction, type OrderActionState } from "../actions";

/*
 * Teillieferungen (Versand ausbauen): Teil einer Bestellung versenden und die Sendungsnummer einer
 * Teilsendung nachtragen. Seit L3 auf Wunsch mit einem Etikett nur für diese Sendung.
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

/** Retouren-Sendungsnummer (beiliegendes Rücksendeetikett) – OTTO verlangt sie beim Versand */
export interface ReturnTracking {
  carrier: string | null;
  trackingNumber: string | null;
}

export function ReturnTrackingFields({
  idPrefix,
  value,
}: {
  idPrefix: string;
  value: ReturnTracking;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Retoure mit" htmlFor={`${idPrefix}-return-carrier`}>
        <select
          id={`${idPrefix}-return-carrier`}
          name="returnCarrier"
          defaultValue={value.carrier ?? "dhl"}
          className={SELECT}
        >
          <option value="dhl">DHL</option>
          <option value="hermes">Hermes</option>
          <option value="gls">GLS</option>
        </select>
      </Field>
      <Field
        label="Retouren-Sendungsnummer"
        htmlFor={`${idPrefix}-return-tracking`}
        hint="Vom beiliegenden Rücksendeetikett – OTTO verlangt sie"
      >
        <Input
          id={`${idPrefix}-return-tracking`}
          name="returnTrackingNumber"
          defaultValue={value.trackingNumber ?? ""}
          autoComplete="off"
          className="font-mono"
        />
      </Field>
    </div>
  );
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

export interface PartialLabel {
  options: { code: string; name: string }[];
  defaultCode: string | null;
  /** Testbestellung: kostenloses Test-Etikett */
  test: boolean;
}

export function PartialShipForm({
  id,
  lines,
  carriers,
  carrier,
  trackingNumber,
  labelId,
  label,
  deliveryNoteUrl,
  returnTracking = null,
}: {
  id: string;
  lines: PartialLine[];
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
  /** Offenes Etikett, das mit dieser Sendung rausgeht */
  labelId: string | null;
  /** Etikett mit erstellen (L3); null, wenn es schon eins gibt oder kein Anbieter verbunden ist */
  label: PartialLabel | null;
  /** gesetzt, wenn der Lieferschein nach dem Versenden aufgehen soll */
  deliveryNoteUrl: string | null;
  /** OTTO: Retouren-Sendungsnummer mit abfragen */
  returnTracking?: ReturnTracking | null;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    shipPartialAction,
    {},
  );
  const [withLabel, setWithLabel] = useState(false);
  const [optionCode, setOptionCode] = useState(label?.defaultCode ?? label?.options[0]?.code ?? "");
  useOpenAfterShip(state, deliveryNoteUrl);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {labelId ? <input type="hidden" name="labelId" value={labelId} /> : null}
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
      {label ? (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="withLabel"
            checked={withLabel}
            onChange={(e) => setWithLabel(e.target.checked)}
            className="size-5"
          />
          <span>
            <span className="block font-medium">Etikett für diese Sendung erstellen</span>
            <span className="block text-muted">
              Gewicht aus den Mengen oben; die Sendungsnummer kommt vom Etikett.
            </span>
          </span>
        </label>
      ) : null}
      {label && withLabel ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {label.test ? (
            <p className="text-sm text-muted sm:col-span-2">
              Testbestellung – es entsteht ein kostenloses Test-Etikett.
            </p>
          ) : null}
          <Field label="Versandart" htmlFor="partial-option">
            <input
              type="hidden"
              name="optionName"
              value={label.options.find((o) => o.code === optionCode)?.name ?? optionCode}
            />
            <select
              id="partial-option"
              name="optionCode"
              value={optionCode}
              onChange={(e) => setOptionCode(e.target.value)}
              className={SELECT}
            >
              {label.options.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gewicht in g (optional)" htmlFor="partial-weight">
            <Input
              id="partial-weight"
              name="weight"
              inputMode="numeric"
              placeholder="berechnet"
              className="font-mono"
            />
          </Field>
        </div>
      ) : (
        <CarrierFields
          idPrefix="partial"
          carriers={carriers}
          carrier={carrier}
          trackingNumber={trackingNumber}
        />
      )}
      {returnTracking ? <ReturnTrackingFields idPrefix="partial" value={returnTracking} /> : null}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending
          ? "Wird gespeichert …"
          : withLabel
            ? "Etikett erstellen und versenden"
            : "Diese Mengen versenden"}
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
  returnTracking = null,
}: {
  id: string;
  shipmentId: string;
  carriers: [string, string][];
  carrier: string | null;
  trackingNumber: string | null;
  returnTracking?: ReturnTracking | null;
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
      {returnTracking ? (
        <ReturnTrackingFields idPrefix={`s-${shipmentId}`} value={returnTracking} />
      ) : null}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full sm:w-auto">
        Sendungsnummer speichern
      </Button>
    </form>
  );
}
