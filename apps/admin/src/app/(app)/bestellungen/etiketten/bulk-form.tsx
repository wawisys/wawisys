"use client";

import { useActionState } from "react";
import { Printer } from "lucide-react";
import { Alert, Button, buttonClass } from "@wawisys/ui";
import { createLabelsAction, type BulkLabelState } from "./actions";

export interface BulkOrder {
  id: string;
  number: number;
  name: string;
  country: string;
  date: string;
  /** „DHL – Paket“, „Test-Etikett“ oder null (keine Versandart für das Land) */
  option: string | null;
  weightKg: string;
}

/** Bestellungen anhaken (die ersten 20 vorausgewählt), Etiketten erstellen, gemeinsam drucken */
export function BulkLabelForm({ orders, max }: { orders: BulkOrder[]; max: number }) {
  const [state, action, pending] = useActionState<BulkLabelState, FormData>(createLabelsAction, {});
  const result = state.result;
  return (
    <div className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {result ? (
        <div className="space-y-3 rounded-card border border-border bg-surface p-4">
          <p className="font-medium">
            {result.created.length} {result.created.length === 1 ? "Etikett" : "Etiketten"} erstellt
            {result.shipped > 0 ? `, ${result.shipped} als versendet markiert` : ""}.
          </p>
          {result.created.length > 0 ? (
            <a
              href={`/bestellungen/etiketten/pdf?l=${result.created.map((c) => c.labelId).join(",")}`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("primary")}
            >
              <Printer aria-hidden className="size-4" />
              Alle drucken (PDF)
            </a>
          ) : null}
          {result.skipped.length > 0 ? (
            <div className="space-y-1">
              <p className="text-sm font-medium">Übersprungen:</p>
              <ul className="space-y-1 text-sm">
                {result.skipped.map((s) => (
                  <li key={s.orderId}>
                    <span className="font-mono">{s.number}</span>: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {orders.length === 0 ? (
        <p className="text-sm text-muted">Keine bezahlte Bestellung wartet auf ein Etikett.</p>
      ) : (
        <form action={action} className="space-y-4">
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {orders.map((o, i) => (
              <li key={o.id}>
                <label className="flex min-h-14 items-start gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    name="ids"
                    value={o.id}
                    defaultChecked={i < max && o.option !== null}
                    disabled={o.option === null}
                    className="mt-0.5 size-5 shrink-0 accent-brand"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-medium">
                      <span className="font-mono">{o.number}</span> · {o.name}
                    </span>
                    <span className="block text-muted">
                      {o.date} · {o.country} · {o.weightKg} kg ·{" "}
                      {o.option ?? "keine Versandart für dieses Land"}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="markShipped"
              defaultChecked
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span>
              Gleich als versendet markieren – jeder Kunde bekommt die Versandmail mit
              Sendungsnummer.
            </span>
          </label>
          <p className="text-xs text-muted">Höchstens {max} Bestellungen auf einmal.</p>
          <Button type="submit" disabled={pending}>
            {pending ? "Erstellt Etiketten …" : "Etiketten erstellen"}
          </Button>
        </form>
      )}
    </div>
  );
}
