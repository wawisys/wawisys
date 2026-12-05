"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { createCategoryAction, type CategoryState } from "./actions";

export function CreateCategoryForm() {
  const [state, action, pending] = useActionState<CategoryState, FormData>(
    createCategoryAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <div className="flex items-end gap-2">
        <Field label="Neue Kategorie" htmlFor="category-name" className="flex-1">
          <Input id="category-name" name="name" required placeholder="z. B. Oberteile" />
        </Field>
        <Button type="submit" disabled={pending}>
          Anlegen
        </Button>
      </div>
    </form>
  );
}
