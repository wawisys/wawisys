"use client";

import { useActionState, useState } from "react";
import {
  describeDays,
  MAX_CANCEL_REASONS,
  RETENTION_OFFER_TYPES,
  type CancelReason,
  type RetentionOfferType,
} from "@wawisys/db/subscriptions";
import { Alert, Button, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveReasonsAction } from "./actions";

/*
 * Kündigungsgründe mit Rückhalteangebot (Sprint S6). Der Kunde sieht sie im Kundenportal, wenn er
 * kündigt; das Angebot ist immer überspringbar. „Anderer Grund“ mit Freitext kommt immer dazu.
 */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

function ReasonRow({ index, reason }: { index: number; reason: CancelReason | null }) {
  const offer = reason?.offer ?? null;
  const [type, setType] = useState<RetentionOfferType | "">(offer?.type ?? "");
  return (
    <li className="space-y-2 py-3">
      <input type="hidden" name={`reasonId${index}`} value={reason?.id ?? ""} />
      <Input
        name={`reasonLabel${index}`}
        defaultValue={reason?.label ?? ""}
        maxLength={80}
        placeholder="Neuer Grund, z. B. „Ich ziehe um“"
        aria-label={`Grund ${index + 1}`}
      />
      <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center">
        <label className="block w-full sm:max-w-xs">
          <span className="sr-only">Angebot zu Grund {index + 1}</span>
          <select
            name={`offerType${index}`}
            value={type}
            onChange={(e) => setType(e.target.value as RetentionOfferType | "")}
            className={SELECT}
          >
            <option value="">Kein Angebot</option>
            {Object.entries(RETENTION_OFFER_TYPES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {type === "discount" ? (
          <div className="flex items-center gap-2">
            <Input
              name={`offerPercent${index}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              defaultValue={offer?.type === "discount" ? offer.percent : 15}
              className="w-20"
              aria-label="Prozent"
            />
            <span>% für</span>
            <Input
              name={`offerDeliveries${index}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={12}
              defaultValue={offer?.type === "discount" ? offer.deliveries : 3}
              className="w-20"
              aria-label="Lieferungen"
            />
            <span>Lieferungen</span>
          </div>
        ) : null}
        {type === "pause" ? (
          <div className="flex items-center gap-2">
            <Input
              name={`offerDays${index}`}
              type="number"
              inputMode="numeric"
              min={7}
              max={365}
              defaultValue={offer?.type === "pause" ? offer.days : 60}
              className="w-24"
              aria-label="Tage"
            />
            <span>Tage{offer?.type === "pause" ? ` (${describeDays(offer.days)})` : ""}</span>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function ReasonsForm({ reasons }: { reasons: CancelReason[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveReasonsAction, {});
  // Vorhandene Gründe plus freie Zeilen bis zur Höchstzahl (höchstens zwei auf einmal)
  const rows = [
    ...reasons,
    ...Array<null>(Math.min(2, MAX_CANCEL_REASONS - reasons.length)).fill(null),
  ];
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <ul className="divide-y divide-border">
        {rows.map((r, i) => (
          <ReasonRow key={r?.id ?? `neu-${i}`} index={i} reason={r} />
        ))}
        <li className="py-3 text-sm text-muted">Anderer Grund (Freitext) – immer dabei</li>
      </ul>
      <p className="text-sm text-muted">
        Feld leeren, um einen Grund zu entfernen. „Längeres Intervall“ erscheint nur, wenn es für
        alle Artikel des Abos einen Plan mit längerem Intervall gibt. Jedes Abo bekommt höchstens
        ein Angebot im Jahr. Der Kündigungsbutton im Shop zeigt keine Angebote.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Speichern …" : "Kündigungsgründe speichern"}
      </Button>
    </form>
  );
}
