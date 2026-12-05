"use client";

import { useActionState } from "react";
import { payRenewalAction, type PayState } from "./actions";

/** „Jetzt bezahlen“ bzw. „Zahlungsart aktualisieren“ für eine offene Abo-Lieferung */
export function PayButton({ token, label }: { token: string; label: string }) {
  const [state, action, pending] = useActionState<PayState, FormData>(
    () => payRenewalAction(token),
    {},
  );
  return (
    <form action={action} className="space-y-2">
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="shop-button min-h-12 w-full rounded-button px-5 font-medium disabled:opacity-60 sm:w-auto"
      >
        {pending ? "Einen Moment …" : label}
      </button>
    </form>
  );
}
