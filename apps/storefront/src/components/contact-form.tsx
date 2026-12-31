"use client";

import { useActionState, useId } from "react";
import { usePathname } from "next/navigation";
import { sendContactAction, type ContactState } from "@/app/site/[key]/contact-actions";

const INPUT =
  "min-h-11 w-full min-w-0 rounded-control border border-border bg-surface px-3 py-2 text-base text-ink aria-invalid:border-danger";

/**
 * Formular des Abschnitts „Kontaktformular“ (Sprint W9). Funktioniert auch ohne JavaScript (Server-
 * Aktion). Das versteckte Feld „website“ fängt Bots.
 */
export function ContactForm({
  cta,
  topicLabel,
  topics,
  privacyHref,
}: {
  cta: string;
  topicLabel: string;
  topics: string[];
  privacyHref: string;
}) {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContactAction, {});
  const path = usePathname();
  const id = useId();
  if (state.ok)
    return (
      <p role="status" className="text-lg font-medium">
        Danke für deine Anfrage! Wir melden uns per E-Mail bei dir.
      </p>
    );
  const err = (name: string) => state.fieldErrors?.[name];
  const aria = (name: string) => ({
    "aria-invalid": err(name) ? (true as const) : undefined,
    "aria-describedby": err(name) ? `${id}-${name}-error` : undefined,
  });
  const message = (name: string) =>
    err(name) ? (
      <p id={`${id}-${name}-error`} className="text-sm font-medium text-danger">
        {err(name)}
      </p>
    ) : null;
  return (
    <form action={action} className="w-full max-w-xl space-y-4 text-left" noValidate>
      <input type="hidden" name="page" value={path} />
      <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {state.error ? (
        <p role="alert" className="font-medium">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`${id}-name`} className="text-sm font-medium">
            Name
          </label>
          <input
            id={`${id}-name`}
            name="name"
            required
            maxLength={80}
            autoComplete="name"
            defaultValue={state.values?.name}
            className={INPUT}
            {...aria("name")}
          />
          {message("name")}
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-email`} className="text-sm font-medium">
            E-Mail-Adresse
          </label>
          <input
            id={`${id}-email`}
            type="email"
            name="email"
            required
            maxLength={200}
            autoComplete="email"
            inputMode="email"
            defaultValue={state.values?.email}
            className={INPUT}
            {...aria("email")}
          />
          {message("email")}
        </div>
      </div>
      {topics.length > 0 ? (
        <div className="space-y-1">
          <label htmlFor={`${id}-topic`} className="text-sm font-medium">
            {topicLabel || "Thema"}
          </label>
          <select
            // Nach einer Fehlermeldung die Auswahl behalten (React setzt das Formular zurück)
            key={state.values?.topic ?? ""}
            id={`${id}-topic`}
            name="topic"
            defaultValue={state.values?.topic ?? topics[0]}
            className={INPUT}
          >
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="space-y-1">
        <label htmlFor={`${id}-message`} className="text-sm font-medium">
          Nachricht
        </label>
        <textarea
          id={`${id}-message`}
          name="message"
          required
          rows={5}
          maxLength={3000}
          defaultValue={state.values?.message}
          className={INPUT}
          {...aria("message")}
        />
        {message("message")}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="shop-button inline-flex min-h-11 items-center justify-center rounded-button px-5 font-medium disabled:opacity-60"
      >
        {cta || "Anfrage senden"}
      </button>
      <p className="text-xs opacity-80">
        Wir nutzen deine Angaben nur, um deine Anfrage zu beantworten. Mehr dazu in der{" "}
        <a href={privacyHref} className="underline">
          Datenschutzerklärung
        </a>
        .
      </p>
    </form>
  );
}
