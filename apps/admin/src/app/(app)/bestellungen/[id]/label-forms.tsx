"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { OrderActionState } from "../actions";
import { cancelLabelAction, createLabelAction } from "./label-actions";

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

function Messages({ state }: { state: OrderActionState }) {
  return (
    <>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
    </>
  );
}

/** Etikett erstellen: Versandart (Standard der Zone vorausgewählt), Gewicht, gleich versenden */
export function CreateLabelForm({
  orderId,
  options,
  defaultCode,
  weight,
  paid,
  test,
}: {
  orderId: string;
  options: { code: string; name: string }[];
  defaultCode: string | null;
  weight: number;
  /** Noch nicht versendet – dann ist „als versendet markieren“ vorbelegt */
  paid: boolean;
  test: boolean;
}) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    createLabelAction,
    {},
  );
  const [code, setCode] = useState(defaultCode ?? options[0]?.code ?? "");
  return (
    <form action={action} className="space-y-3">
      <Messages state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="test" value={test ? "1" : ""} />
      <input
        type="hidden"
        name="optionName"
        value={options.find((o) => o.code === code)?.name ?? ""}
      />
      {test ? (
        <p className="text-sm text-muted">
          Testbestellung: Es entsteht ein kostenloses Test-Etikett
          {options.length > 0 ? " (DHL-Sandbox)" : " von Sendcloud"}.
        </p>
      ) : null}
      {options.length > 0 || !test ? (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Versandart</span>
          <select
            name="optionCode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required={!test}
            className={field}
          >
            {options.length === 0 ? <option value="">Keine Versandart verfügbar</option> : null}
            {options.map((o) => (
              <option key={o.code} value={o.code}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="block max-w-48 space-y-1">
        <span className="text-sm font-medium">Gewicht (g)</span>
        <input
          name="weight"
          type="number"
          inputMode="numeric"
          min={1}
          max={70000}
          step={1}
          defaultValue={weight}
          required
          className={field}
        />
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="markShipped"
          defaultChecked={paid}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          {paid
            ? "Gleich als versendet markieren – der Kunde bekommt die Versandmail mit Sendungsnummer."
            : "Sendungsnummer an der Bestellung ersetzen."}
        </span>
      </label>
      <Button type="submit" disabled={pending || (!test && !code)}>
        {pending ? "Erstellt …" : "Etikett erstellen"}
      </Button>
    </form>
  );
}

export function CancelLabelForm({ orderId, labelId }: { orderId: string; labelId: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(
    cancelLabelAction,
    {},
  );
  return (
    <form
      action={action}
      className="space-y-2"
      onSubmit={(e) => {
        if (!window.confirm("Etikett bei Sendcloud stornieren?")) e.preventDefault();
      }}
    >
      <Messages state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="labelId" value={labelId} />
      <Button type="submit" variant="ghost" className="text-danger" disabled={pending}>
        Etikett stornieren
      </Button>
    </form>
  );
}
