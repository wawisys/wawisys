"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { deleteCompanyAction } from "./actions";

/** Firma löschen: Name eintippen, dann endgültig */
export function DeleteCompanyForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteCompanyAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Field label={`Zur Bestätigung „${name}“ eintippen`} htmlFor="confirm">
        <Input id="confirm" name="confirm" autoComplete="off" required />
      </Field>
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Wird gelöscht …" : "Firma endgültig löschen"}
      </Button>
    </form>
  );
}
