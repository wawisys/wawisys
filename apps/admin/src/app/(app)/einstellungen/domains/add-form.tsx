"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { addDomainAction, type DomainState } from "./actions";

export function AddDomainForm() {
  const [state, action, pending] = useActionState<DomainState, FormData>(addDomainAction, {});
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Field
        label="Domain"
        htmlFor="hostname"
        hint="Zum Beispiel deine-firma.de (www.deine-firma.de kommt automatisch dazu) oder shop.deine-firma.de."
      >
        <Input
          id="hostname"
          name="hostname"
          defaultValue={state.values?.hostname ?? ""}
          placeholder="deine-firma.de"
          autoComplete="off"
          spellCheck={false}
          required
          className="font-mono"
        />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Domain verbinden
      </Button>
    </form>
  );
}
