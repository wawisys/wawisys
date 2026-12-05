"use client";

import { useActionState } from "react";
import { withdrawAction, type WithdrawState } from "./actions";

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base aria-invalid:border-danger";

export function WithdrawForm({ initial }: { initial: Record<string, string> }) {
  const [state, action, pending] = useActionState<WithdrawState, FormData>(withdrawAction, {});

  if (state.received) {
    const r = state.received;
    return (
      <section role="status" className="space-y-4 rounded-card border-2 border-brand p-4">
        <h2 className="font-display text-xl font-semibold">Dein Widerruf ist eingegangen</h2>
        <p>
          Eingang am <strong>{r.at} Uhr</strong>. Eine Eingangsbestätigung mit diesen Angaben geht
          gleich an {r.email}. Die Prüfung des Widerrufs steht noch aus; der Händler meldet sich.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Name</dt>
          <dd>{r.name}</dd>
          <dt className="text-muted">Vertrag</dt>
          <dd>{r.contract}</dd>
          <dt className="text-muted">E-Mail</dt>
          <dd>{r.email}</dd>
          {r.details ? (
            <>
              <dt className="text-muted">Angaben</dt>
              <dd className="whitespace-pre-line">{r.details}</dd>
            </>
          ) : null}
        </dl>
      </section>
    );
  }

  const v = { ...initial, ...state.values };
  const errors = state.fieldErrors ?? {};
  const field = (name: string, label: string, props: Record<string, unknown> = {}) => (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input
        name={name}
        defaultValue={v[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        className={INPUT}
        {...props}
      />
      {errors[name] ? (
        <span id={`${name}-error`} className="block text-xs text-danger">
          {errors[name]}
        </span>
      ) : null}
    </label>
  );

  return (
    <form action={action} className="space-y-4" noValidate>
      {field("name", "Dein Name", { autoComplete: "name", required: true })}
      {field("contract", "Bestellnummer (oder andere Angabe zum Vertrag)", { required: true })}
      {field("email", "E-Mail für die Eingangsbestätigung", {
        type: "email",
        autoComplete: "email",
        required: true,
      })}
      <label className="block space-y-1 text-sm">
        <span>
          Welche Artikel? (optional – ohne Angabe gilt der Widerruf für die ganze Bestellung)
        </span>
        <textarea
          name="details"
          rows={3}
          defaultValue={v.details ?? ""}
          className={INPUT}
          maxLength={2000}
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-button bg-brand font-medium text-brand-contrast disabled:opacity-60"
      >
        {pending ? "Wird übermittelt …" : "Widerruf bestätigen"}
      </button>
    </form>
  );
}
