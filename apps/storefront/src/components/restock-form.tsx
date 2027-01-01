"use client";

import { useActionState, useId } from "react";
import { requestRestockAction, type RestockState } from "@/app/site/[key]/restock-actions";

/**
 * Mail „Wieder da“ (Sprint C15) an einer ausverkauften Variante. Der Einwilligungstext steht direkt
 * am Knopf, das Absenden ist die Einwilligung. Das versteckte Feld „website“ fängt Bots.
 */
export function RestockForm({
  variantId,
  consent,
  privacyHref,
}: {
  variantId: string;
  consent: string;
  privacyHref: string;
}) {
  const [state, action, pending] = useActionState<RestockState, FormData>(requestRestockAction, {});
  const id = useId();
  if (state.ok)
    return (
      <p role="status" className="rounded-card bg-surface-2 p-4 text-sm">
        <span className="font-medium">Fast geschafft!</span> Bitte bestätige den Link in der Mail,
        die wir dir schicken. Wartest du hier schon, kommt keine zweite.
      </p>
    );
  return (
    <form action={action} noValidate className="space-y-3 rounded-card bg-surface-2 p-4">
      <label htmlFor={`${id}-email`} className="block font-medium">
        Bescheid bekommen, sobald der Artikel wieder da ist
      </label>
      <input type="hidden" name="variantId" value={variantId} />
      <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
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
          className="min-h-11 w-full min-w-0 flex-1 rounded-control border border-border bg-surface px-3 text-base aria-invalid:border-danger"
        />
        <button
          type="submit"
          disabled={pending}
          className="shop-button inline-flex min-h-11 shrink-0 items-center justify-center rounded-button px-5 font-medium disabled:opacity-60"
        >
          {pending ? "Wird gesendet …" : "Benachrichtige mich"}
        </button>
      </div>
      {state.error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <p id={`${id}-consent`} className="text-xs text-muted">
        {consent} Mehr dazu in der{" "}
        <a href={privacyHref} className="underline">
          Datenschutzerklärung
        </a>
        .
      </p>
    </form>
  );
}
