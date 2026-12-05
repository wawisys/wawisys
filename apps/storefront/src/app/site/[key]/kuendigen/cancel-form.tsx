"use client";

import { useActionState, useState } from "react";
import { cancelAction, type CancelState } from "./actions";

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base aria-invalid:border-danger";

export function CancelForm() {
  const [state, action, pending] = useActionState<CancelState, FormData>(cancelAction, {});
  const v = state.values ?? {};
  const [kind, setKind] = useState(v.kind || "ordinary");
  const [when, setWhen] = useState(v.when || "next");

  if (state.received) {
    const r = state.received;
    return (
      <section role="status" className="space-y-4 rounded-card border-2 border-brand p-4">
        <h2 className="font-display text-xl font-semibold">Deine Kündigung ist eingegangen</h2>
        <p>
          Eingang am <strong>{r.at} Uhr</strong>. {r.result} Eine Eingangsbestätigung mit diesen
          Angaben geht gleich an {r.email}.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Name</dt>
          <dd>{r.name}</dd>
          <dt className="text-muted">Vertrag</dt>
          <dd>{r.contract}</dd>
          <dt className="text-muted">E-Mail</dt>
          <dd>{r.email}</dd>
          <dt className="text-muted">Art</dt>
          <dd>{r.kind}</dd>
          <dt className="text-muted">Zeitpunkt</dt>
          <dd>{r.effective}</dd>
        </dl>
      </section>
    );
  }

  const errors = state.fieldErrors ?? {};
  const error = (name: string) =>
    errors[name] ? (
      <span id={`${name}-error`} className="block text-xs text-danger">
        {errors[name]}
      </span>
    ) : null;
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
      {error(name)}
    </label>
  );
  const choice = (
    name: string,
    value: string,
    label: string,
    current: string,
    set: (v: string) => void,
  ) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="radio"
        name={name}
        value={value}
        checked={current === value}
        onChange={() => set(value)}
        className="size-5 accent-brand"
      />
      {label}
    </label>
  );

  return (
    <form action={action} className="space-y-4" noValidate>
      {field("name", "Dein Name", { autoComplete: "name", required: true })}
      {field("contract", "Abo-Nummer (oder andere Angabe zum Vertrag)", { required: true })}
      {field("email", "E-Mail-Adresse deines Abos (für die Eingangsbestätigung)", {
        type: "email",
        autoComplete: "email",
        required: true,
      })}
      <fieldset className="space-y-1">
        <legend className="text-sm">Art der Kündigung</legend>
        {choice("kind", "ordinary", "Ordentliche Kündigung", kind, setKind)}
        {choice("kind", "extraordinary", "Außerordentliche Kündigung (mit Grund)", kind, setKind)}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>
          {kind === "extraordinary" ? "Grund der Kündigung" : "Grund (optional, hilft dem Händler)"}
        </span>
        <textarea
          name="reason"
          rows={3}
          defaultValue={v.reason ?? ""}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? "reason-error" : undefined}
          className={INPUT}
          maxLength={2000}
        />
        {error("reason")}
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm">Zeitpunkt</legend>
        {choice("when", "next", "Zum nächstmöglichen Zeitpunkt", when, setWhen)}
        {choice("when", "date", "Zu einem bestimmten Datum", when, setWhen)}
        {when === "date" ? field("date", "Datum", { type: "date" }) : null}
      </fieldset>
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
        {pending ? "Wird übermittelt …" : "Jetzt kündigen"}
      </button>
    </form>
  );
}
