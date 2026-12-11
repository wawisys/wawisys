"use client";

import { useActionState, useId } from "react";
import { usePathname } from "next/navigation";
import {
  subscribeNewsletterAction,
  type NewsletterState,
} from "@/app/site/[key]/newsletter-actions";

/**
 * Anmeldeformular des Newsletter-Abschnitts (W4). Funktioniert auch ohne JavaScript (Server-
 * Aktion). Der Einwilligungstext steht direkt am Knopf; ein Häkchen gibt es nicht, das Absenden
 * ist die Einwilligung. Das versteckte Feld „website“ fängt Bots.
 */
export function NewsletterForm({
  cta,
  consent,
  privacyHref,
}: {
  cta: string;
  consent: string;
  privacyHref: string;
}) {
  const [state, action, pending] = useActionState<NewsletterState, FormData>(
    subscribeNewsletterAction,
    {},
  );
  const path = usePathname();
  const id = useId();
  if (state.ok)
    return (
      <p role="status" className="text-lg font-medium">
        Fast geschafft! Bitte bestätige deine Anmeldung über den Link in der Mail, die wir dir
        gerade geschickt haben.
      </p>
    );
  return (
    <form action={action} className="w-full max-w-lg space-y-3" noValidate>
      <input type="hidden" name="source" value={path} />
      <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">
          E-Mail-Adresse
        </label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="Deine E-Mail-Adresse"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={`${state.error ? `${id}-error ` : ""}${id}-consent`}
          className="min-h-11 w-full min-w-0 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-base text-ink aria-invalid:border-danger"
        />
        <button
          type="submit"
          disabled={pending}
          className="shop-button inline-flex min-h-11 shrink-0 items-center justify-center rounded-button px-5 font-medium disabled:opacity-60"
        >
          {cta || "Anmelden"}
        </button>
      </div>
      {state.error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium">
          {state.error}
        </p>
      ) : null}
      <p id={`${id}-consent`} className="text-xs opacity-80">
        {consent} Mehr dazu in der{" "}
        <a href={privacyHref} className="underline">
          Datenschutzerklärung
        </a>
        .
      </p>
    </form>
  );
}
