"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { Alert, Button, Field, Input, Textarea } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { selectClass } from "../../einkauf/ui";
import { saveReorderRuleAction, saveReorderTemplateAction } from "./actions";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

/** Behält die Eingaben bei einem Fehler: React setzt Formulare nach `action` sonst zurück */
function KeepForm({
  action,
  submit,
  children,
}: {
  action: Action;
  submit: string;
  children: ReactNode;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => run(form));
      }}
    >
      {children}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {submit}
      </Button>
    </form>
  );
}

export interface RuleValues {
  supplierId: string;
  minStock: string;
  quantity: string;
  email: string;
  mode: "approval" | "auto";
  active: boolean;
}

export function RuleForm({
  variantId,
  values,
  suppliers,
}: {
  variantId: string;
  values: RuleValues;
  suppliers: { id: string; name: string; email: string | null }[];
}) {
  return (
    <KeepForm action={saveReorderRuleAction} submit="Regel speichern">
      <input type="hidden" name="variantId" value={variantId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Mindestbestand"
          htmlFor="rule-min"
          hint="Ab diesem Bestand wird bestellt. Gilt auch für die Warnung im Lager."
        >
          <Input
            id="rule-min"
            name="minStock"
            inputMode="numeric"
            required
            defaultValue={values.minStock}
          />
        </Field>
        <Field label="Bestellmenge" htmlFor="rule-quantity" hint="Immer diese Stückzahl.">
          <Input
            id="rule-quantity"
            name="quantity"
            inputMode="numeric"
            required
            defaultValue={values.quantity}
          />
        </Field>
        <Field label="Lieferant" htmlFor="rule-supplier">
          <select
            id="rule-supplier"
            name="supplierId"
            required
            defaultValue={values.supplierId}
            className={selectClass}
          >
            <option value="">Bitte wählen</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.email ? ` (${s.email})` : " (ohne E-Mail)"}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Andere E-Mail-Adresse"
          htmlFor="rule-email"
          hint="Leer = Adresse des Lieferanten."
        >
          <Input id="rule-email" name="email" type="email" defaultValue={values.email} />
        </Field>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Wie bestellen?</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="mode"
            value="approval"
            defaultChecked={values.mode === "approval"}
            className="size-5 shrink-0 accent-brand"
          />
          Erst freigeben – du bekommst eine Mail und schickst die Bestellung selbst ab
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="radio"
            name="mode"
            value="auto"
            defaultChecked={values.mode === "auto"}
            className="size-5 shrink-0 accent-brand"
          />
          Sofort senden – die Bestellung geht ohne Rückfrage an den Lieferanten
        </label>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="active"
          defaultChecked={values.active}
          className="size-5 shrink-0 accent-brand"
        />
        Regel ist aktiv
      </label>
    </KeepForm>
  );
}

export function TemplateForm({
  supplierId,
  subject,
  body,
  subjectPlaceholder,
  bodyPlaceholder,
}: {
  supplierId: string;
  subject: string;
  body: string;
  subjectPlaceholder: string;
  bodyPlaceholder: string;
}) {
  return (
    <KeepForm action={saveReorderTemplateAction} submit="Vorlage speichern">
      <input type="hidden" name="supplierId" value={supplierId} />
      <Field label="Betreff" htmlFor="template-subject">
        <Input
          id="template-subject"
          name="subject"
          defaultValue={subject}
          placeholder={subjectPlaceholder}
        />
      </Field>
      <Field
        label="Text"
        htmlFor="template-body"
        hint={
          supplierId
            ? "Leere Felder nehmen die Vorlage der Firma."
            : "Leere Felder nehmen den Standardtext, der hier grau steht."
        }
      >
        <Textarea
          id="template-body"
          name="body"
          rows={16}
          defaultValue={body}
          placeholder={bodyPlaceholder}
        />
      </Field>
    </KeepForm>
  );
}
