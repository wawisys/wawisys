"use client";

import { useActionState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../../(auth)/actions";
import { deleteDiscountCodeAction } from "../actions";

/** Löschen geht nur, solange der Code nie eingelöst wurde */
export function DeleteDiscountCode({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    deleteDiscountCodeAction,
    {},
  );
  return (
    <form
      action={action}
      className="mt-4 space-y-2"
      onSubmit={(e) => {
        if (!confirm("Rabattcode löschen?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        Rabattcode löschen
      </Button>
    </form>
  );
}
