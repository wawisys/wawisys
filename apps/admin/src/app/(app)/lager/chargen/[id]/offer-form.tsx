"use client";

import { useActionState, useState } from "react";
import { formatPrice } from "@wawisys/db/catalog";
import { formatBestBefore } from "@wawisys/db/batches";
import {
  DEFAULT_OFFER_END_DAYS,
  DEFAULT_OFFER_STEPS,
  lastSaleDay,
  offerPrice,
} from "@wawisys/db/offers";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { startOfferAction, type BatchFormState } from "../../actions";

/*
 * Angebot je Charge starten (KI Automat Sprint 2): Stufen nach Restlaufzeit und Ende vor dem MHD.
 * Vorgabe 20 / 30 / 50 %, Ende 17 Tage vor dem MHD; die Vorschau rechnet die Preise mit.
 */

const ROWS = 3;

export function OfferForm({
  batchId,
  bestBefore,
  listPrice,
}: {
  batchId: string;
  bestBefore: string;
  listPrice: number;
}) {
  const [state, action, pending] = useActionState<BatchFormState, FormData>(startOfferAction, {});
  const [percents, setPercents] = useState(
    Array.from({ length: ROWS }, (_, i) => String(DEFAULT_OFFER_STEPS[i]?.percent ?? "")),
  );
  const [endDays, setEndDays] = useState(String(DEFAULT_OFFER_END_DAYS));
  const end = /^\d+$/.test(endDays) ? lastSaleDay(bestBefore, Number(endDays)) : null;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="batchId" value={batchId} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <div className="space-y-2">
        {Array.from({ length: ROWS }, (_, i) => {
          const percent = Number(percents[i]);
          return (
            <div
              key={i}
              className="grid grid-cols-[8rem_1fr] items-end gap-3 sm:grid-cols-[8rem_12rem_1fr]"
            >
              <Field label={`Stufe ${i + 1}: Rabatt %`} htmlFor={`offer-percent-${i}`}>
                <Input
                  id={`offer-percent-${i}`}
                  name={`percent${i}`}
                  inputMode="numeric"
                  value={percents[i]}
                  onChange={(e) =>
                    setPercents((p) => p.map((v, j) => (j === i ? e.target.value : v)))
                  }
                />
              </Field>
              {i === 0 ? (
                <p className="flex min-h-11 items-center text-sm text-muted">ab Start</p>
              ) : (
                <Field label={`Stufe ${i + 1}: ab Tagen vor MHD`} htmlFor={`offer-days-${i}`}>
                  <Input
                    id={`offer-days-${i}`}
                    name={`days${i}`}
                    inputMode="numeric"
                    defaultValue={String(DEFAULT_OFFER_STEPS[i]?.daysLeft ?? "")}
                  />
                </Field>
              )}
              <p className="col-span-2 flex min-h-11 items-center text-sm tabular-nums sm:col-span-1">
                {percent > 0 && percent <= 90
                  ? `${formatPrice(offerPrice(listPrice, percent))} statt ${formatPrice(listPrice)}`
                  : ""}
              </p>
            </div>
          );
        })}
      </div>
      <Field
        label="Ende: Tage vor dem MHD"
        htmlFor="offer-end"
        hint={
          end
            ? `Letzter Verkaufstag ${formatBestBefore(end)} – danach zählt die Charge wieder normal.`
            : undefined
        }
      >
        <Input
          id="offer-end"
          name="endDays"
          inputMode="numeric"
          value={endDays}
          onChange={(e) => setEndDays(e.target.value)}
          className="max-w-32"
        />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Wird gestartet …" : "Angebot starten"}
      </Button>
    </form>
  );
}
