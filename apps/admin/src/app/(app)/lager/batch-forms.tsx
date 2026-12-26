"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import {
  sendRecallAction,
  setBatchTrackedAction,
  setBestBeforeAction,
  type BatchFormState,
} from "./actions";

/* Chargen und MHD (Phase M2): kleine Formulare für Lager und Charge */

function Message({ state }: { state: BatchFormState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

export function BatchTrackedForm({
  productId,
  tracked,
  showBestBefore,
  disabled,
}: {
  productId: string;
  tracked: boolean;
  showBestBefore: boolean;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(
    setBatchTrackedAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      <Message state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 flex-1 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="tracked"
            defaultChecked={tracked}
            disabled={disabled}
            className="size-5 accent-brand"
          />
          Chargenpflicht – Wareneingang nur mit Charge und MHD (z. B. Lebensmittel, Kosmetik)
        </label>
        <label className="flex min-h-11 basis-full items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="showBestBefore"
            defaultChecked={showBestBefore}
            disabled={disabled}
            className="size-5 accent-brand"
          />
          MHD im Shop zeigen – „Mindestens haltbar bis“ der Charge, die als Nächstes verkauft wird
        </label>
        {disabled ? null : (
          <Button type="submit" variant="secondary" disabled={pending}>
            Speichern
          </Button>
        )}
      </div>
    </form>
  );
}

export function BestBeforeForm({ batchId, value }: { batchId: string; value: string }) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(
    setBestBeforeAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="batchId" value={batchId} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="MHD korrigieren" htmlFor="best-before" hint="Leer = ohne MHD">
          <Input
            id="best-before"
            name="bestBefore"
            inputMode="numeric"
            autoComplete="off"
            placeholder="31.12.2027"
            defaultValue={value}
          />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          MHD speichern
        </Button>
      </div>
    </form>
  );
}

/** Rückruf an die Käufer einer Charge (M3): Text vorbefüllt, vor dem Senden prüfen */
export function RecallForm({
  batchId,
  subject,
  body,
  recipients,
}: {
  batchId: string;
  subject: string;
  body: string;
  recipients: number;
}) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(sendRecallAction, {});
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        const question =
          recipients > 0
            ? `Rückruf jetzt an ${recipients} ${recipients === 1 ? "Adresse" : "Adressen"} senden und die Charge sperren?`
            : "Niemand bekommt eine Mail – trotzdem festhalten und die Charge sperren?";
        if (!window.confirm(question)) e.preventDefault();
      }}
    >
      <input type="hidden" name="batchId" value={batchId} />
      <Message state={state} />
      <Field label="Betreff" htmlFor="recall-subject">
        <Input id="recall-subject" name="subject" maxLength={200} required defaultValue={subject} />
      </Field>
      <Field
        label="Text"
        htmlFor="recall-body"
        hint="Leerzeilen trennen Absätze. Antworten der Kunden gehen an deine Firmenadresse."
      >
        <textarea
          id="recall-body"
          name="body"
          required
          maxLength={10000}
          rows={12}
          defaultValue={body}
          className="w-full rounded-control border border-border bg-surface px-3 py-2 text-base sm:text-sm"
        />
      </Field>
      <Button type="submit" disabled={pending}>
        Rückruf senden und Charge sperren
      </Button>
    </form>
  );
}
