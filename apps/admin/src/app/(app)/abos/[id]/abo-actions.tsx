"use client";

import { useActionState, type ReactNode } from "react";
import { formatPrice } from "@wawisys/db/catalog";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import {
  addressAction,
  cancelAction,
  decideAction,
  intervalAction,
  pauseAction,
  priceAction,
  quantityAction,
  renewNowAction,
  rescheduleAction,
  resendAction,
  resumeAction,
  skipAction,
  swapAction,
  type AboActionState,
} from "../actions";

/*
 * Aktionen am Abo (Sprint S5): je Aktion ein aufklappbarer Bereich mit eigenem Formular – auf dem
 * Handy wie am Rechner. Ergebnis und Fehler stehen im Bereich selbst.
 */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

type Action = (prev: AboActionState, form: FormData) => Promise<AboActionState>;

function Section({
  id,
  title,
  action,
  submit,
  danger,
  children,
}: {
  id: string;
  title: string;
  action: Action;
  submit: string;
  danger?: boolean;
  children?: ReactNode;
}) {
  const [state, run, pending] = useActionState<AboActionState, FormData>(action, {});
  return (
    <details className="group rounded-control border border-border bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-medium">
        {title}
        <span aria-hidden className="text-muted group-open:rotate-90">
          ›
        </span>
      </summary>
      <form action={run} className="space-y-3 border-t border-border p-4">
        <input type="hidden" name="id" value={id} />
        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        {children}
        <Button
          type="submit"
          variant={danger ? "danger" : "primary"}
          disabled={pending}
          className="w-full sm:w-auto"
        >
          {pending ? "Einen Moment …" : submit}
        </Button>
      </form>
    </details>
  );
}

export interface AboActionsProps {
  id: string;
  status: string;
  hasNext: boolean;
  locked: boolean;
  nextDay: string | null;
  today: string;
  lines: { id: string; label: string; quantity: number; price: string }[];
  plans: { id: string; label: string; total: number | null }[];
  swap: { variantId: string; label: string; price: number }[];
  address: Record<
    "name" | "company" | "street" | "street2" | "postalCode" | "city" | "country",
    string
  >;
  cancellations: { id: string; label: string }[];
}

export function AboActions(p: AboActionsProps) {
  const running = ["active", "cancelled"].includes(p.status) && p.hasNext;
  const open = ["active", "cancelled", "paused"].includes(p.status);
  const lineSelect = (
    <Field label="Position" htmlFor="lineId">
      <select id="lineId" name="lineId" className={SELECT}>
        {p.lines.map((l) => (
          <option key={l.id} value={l.id}>
            {l.quantity} × {l.label}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="space-y-2">
      {p.cancellations.map((c) => (
        <Section
          key={c.id}
          id={p.id}
          title={`Kündigung prüfen: ${c.label}`}
          action={decideAction}
          submit="Entscheidung senden"
        >
          <input type="hidden" name="cancellationId" value={c.id} />
          <fieldset className="space-y-1 text-sm">
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="decision" value="accepted" defaultChecked />
              Übernehmen (außerordentlich: sofort, sonst zum nächstmöglichen Termin)
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="decision" value="rejected" />
              Ablehnen
            </label>
          </fieldset>
          <Field label="Grund (bei Ablehnung Pflicht, steht in der Mail)" htmlFor={`note-${c.id}`}>
            <textarea id={`note-${c.id}`} name="note" rows={3} className={`${SELECT} py-2`} />
          </Field>
        </Section>
      ))}
      {running && !p.locked ? (
        <Section
          id={p.id}
          title="Verlängerung jetzt auslösen"
          action={renewNowAction}
          submit="Jetzt bestellen und abbuchen"
        >
          <p className="text-sm text-muted">
            Legt die nächste Bestellung sofort an und bucht ab bzw. schickt die Rechnung. Die
            folgenden Termine richten sich nach heute.
          </p>
        </Section>
      ) : null}
      {running && !p.locked ? (
        <Section
          id={p.id}
          title="Nächste Lieferung überspringen"
          action={skipAction}
          submit="Überspringen"
        />
      ) : null}
      {running && !p.locked ? (
        <Section
          id={p.id}
          title="Termin verschieben"
          action={rescheduleAction}
          submit="Verschieben"
        >
          <Field label="Neuer Termin" htmlFor="date">
            <Input
              id="date"
              name="date"
              type="date"
              min={p.today}
              defaultValue={p.nextDay ?? ""}
              required
            />
          </Field>
        </Section>
      ) : null}
      {p.status === "active" && !p.locked ? (
        <Section id={p.id} title="Pausieren" action={pauseAction} submit="Pausieren">
          <Field label="Bis (leer = bis auf Weiteres)" htmlFor="until">
            <Input id="until" name="until" type="date" min={p.today} />
          </Field>
        </Section>
      ) : null}
      {p.status === "paused" ? (
        <Section id={p.id} title="Fortsetzen" action={resumeAction} submit="Fortsetzen">
          <Field label="Nächste Lieferung am" htmlFor="resume">
            <Input
              id="resume"
              name="date"
              type="date"
              min={p.today}
              defaultValue={p.nextDay ?? p.today}
              required
            />
          </Field>
        </Section>
      ) : null}
      {running && !p.locked && p.plans.length > 0 ? (
        <Section
          id={p.id}
          title="Intervall ändern"
          action={intervalAction}
          submit="Intervall ändern"
        >
          <Field label="Neuer Plan" htmlFor="planId">
            <select id="planId" name="planId" className={SELECT}>
              {p.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.label}
                  {plan.total !== null ? ` – ${formatPrice(plan.total)} je Lieferung` : ""}
                </option>
              ))}
            </select>
          </Field>
        </Section>
      ) : null}
      {open && p.lines.length > 0 ? (
        <Section id={p.id} title="Menge ändern" action={quantityAction} submit="Speichern">
          {lineSelect}
          <Field label="Menge je Lieferung" htmlFor="quantity">
            <Input
              id="quantity"
              name="quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              defaultValue={p.lines[0]?.quantity ?? 1}
              required
            />
          </Field>
        </Section>
      ) : null}
      {open && p.lines.length > 0 ? (
        <Section id={p.id} title="Preis ändern" action={priceAction} submit="Preis speichern">
          {lineSelect}
          <Field label="Neuer Grundpreis je Stück (vor Abo-Rabatt)" htmlFor="price">
            <Input
              id="price"
              name="price"
              inputMode="decimal"
              defaultValue={p.lines[0]?.price ?? ""}
              className="font-mono"
              required
            />
          </Field>
          <p className="text-sm text-muted">
            Senken gilt ab der nächsten Lieferung. Erhöhen wird angekündigt: Der Kunde bekommt eine
            Mail mit Hinweis auf sein Kündigungsrecht, der neue Preis gilt ab der ersten Lieferung
            in 4 Wochen.
          </p>
        </Section>
      ) : null}
      {open && p.swap.length > 1 ? (
        <Section id={p.id} title="Artikel tauschen" action={swapAction} submit="Tauschen">
          {lineSelect}
          <Field label="Stattdessen" htmlFor="variantId">
            <select id="variantId" name="variantId" className={SELECT}>
              {p.swap.map((o) => (
                <option key={o.variantId} value={o.variantId}>
                  {o.label} – {formatPrice(o.price)}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-sm text-muted">
            Der heutige Preis des neuen Artikels wird zum Grundpreis.
          </p>
        </Section>
      ) : null}
      {open ? (
        <Section id={p.id} title="Lieferadresse ändern" action={addressAction} submit="Speichern">
          {(
            [
              ["name", "Name"],
              ["company", "Firma (optional)"],
              ["street", "Straße und Hausnummer"],
              ["street2", "Adresszusatz (optional)"],
              ["postalCode", "PLZ"],
              ["city", "Ort"],
              ["country", "Land (Kürzel, z. B. DE)"],
            ] as const
          ).map(([name, label]) => (
            <Field key={name} label={label} htmlFor={`addr-${name}`}>
              <Input id={`addr-${name}`} name={name} defaultValue={p.address[name]} />
            </Field>
          ))}
        </Section>
      ) : null}
      <Section
        id={p.id}
        title="Bestätigung erneut senden"
        action={resendAction}
        submit="Erneut senden"
      >
        <p className="text-sm text-muted">
          Schickt dem Kunden die Bestellbestätigung der ersten Lieferung mit allen Abo-Bedingungen
          noch einmal.
        </p>
      </Section>
      {open ? (
        <Section id={p.id} title="Abo kündigen" action={cancelAction} submit="Kündigen" danger>
          <fieldset className="space-y-1 text-sm">
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="mode" value="next" defaultChecked />
              Zum nächsten Termin (eine schon bestellte Lieferung kommt noch)
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="mode" value="now" />
              Sofort, keine weitere Lieferung
            </label>
          </fieldset>
          <Field label="Grund (optional, steht im Verlauf)" htmlFor="reason">
            <Input id="reason" name="reason" />
          </Field>
        </Section>
      ) : null}
    </div>
  );
}
