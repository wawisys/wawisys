"use client";

import { useActionState, useState } from "react";
import type { Address } from "@wawisys/db";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import type { FormState } from "../../(auth)/actions";
import { saveCustomerAction } from "./actions";

export interface CustomerFormValues {
  id?: string;
  email: string;
  firstName: string;
  lastName: string;
  company: string;
  phone: string;
  billingAddress: Address | null;
  shippingAddress: Address | null;
  note: string;
}

const COUNTRIES = [
  ["DE", "Deutschland"],
  ["AT", "Österreich"],
  ["CH", "Schweiz"],
  ["LI", "Liechtenstein"],
  ["LU", "Luxemburg"],
  ["NL", "Niederlande"],
  ["BE", "Belgien"],
  ["FR", "Frankreich"],
  ["IT", "Italien"],
  ["DK", "Dänemark"],
  ["PL", "Polen"],
] as const;

function AddressFields({
  prefix,
  value,
  errors,
  submitted,
}: {
  prefix: string;
  value: Address | null;
  errors: Record<string, string>;
  /** Eingaben aus dem letzten Absenden (nach Fehlern), haben Vorrang vor `value` */
  submitted?: Record<string, string> | undefined;
}) {
  const f = (name: keyof Address, label: string, props: Record<string, string> = {}) => (
    <Field label={label} htmlFor={`${prefix}.${name}`} error={errors[`${prefix}.${name}`]}>
      <Input
        id={`${prefix}.${name}`}
        name={`${prefix}.${name}`}
        defaultValue={submitted?.[`${prefix}.${name}`] ?? value?.[name] ?? ""}
        aria-invalid={Boolean(errors[`${prefix}.${name}`])}
        {...props}
      />
    </Field>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {f("name", "Name auf der Adresse", { autoComplete: "name" })}
        {f("company", "Firma (optional)", { autoComplete: "organization" })}
      </div>
      {f("street", "Straße und Hausnummer", { autoComplete: "address-line1" })}
      {f("street2", "Adresszusatz (optional)", { autoComplete: "address-line2" })}
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr_12rem]">
        {f("postalCode", "PLZ", { autoComplete: "postal-code" })}
        {f("city", "Ort", { autoComplete: "address-level2" })}
        <Field label="Land" htmlFor={`${prefix}.country`} error={errors[`${prefix}.country`]}>
          <select
            id={`${prefix}.country`}
            name={`${prefix}.country`}
            defaultValue={submitted?.[`${prefix}.country`] ?? value?.country ?? "DE"}
            className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
          >
            {COUNTRIES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  );
}

export function CustomerForm({ initial }: { initial: CustomerFormValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCustomerAction, {});
  const [differentShipping, setDifferentShipping] = useState(Boolean(initial.shippingAddress));
  const errors = state.fieldErrors ?? {};
  const text = (
    name: keyof CustomerFormValues,
    label: string,
    props: Record<string, string> = {},
  ) => (
    <Field label={label} htmlFor={name} error={errors[name]}>
      <Input
        id={name}
        name={name}
        defaultValue={state.values?.[name] ?? String(initial[name] ?? "")}
        aria-invalid={Boolean(errors[name])}
        {...props}
      />
    </Field>
  );

  return (
    <form action={action} className="space-y-6">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}

      <Card className="space-y-4">
        <h2 className="font-medium">Kontakt</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("firstName", "Vorname", { autoComplete: "given-name" })}
          {text("lastName", "Nachname", { autoComplete: "family-name" })}
        </div>
        {text("company", "Firma (optional)", { autoComplete: "organization" })}
        <div className="grid gap-4 sm:grid-cols-2">
          {text("email", "E-Mail", { type: "email", autoComplete: "email" })}
          {text("phone", "Telefon", { type: "tel", autoComplete: "tel" })}
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-medium">Rechnungsadresse</h2>
        <AddressFields
          prefix="billing"
          value={initial.billingAddress}
          errors={errors}
          submitted={state.values}
        />
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="differentShipping"
            checked={differentShipping}
            onChange={(e) => setDifferentShipping(e.target.checked)}
            className="size-5 accent-brand"
          />
          Abweichende Lieferadresse
        </label>
      </Card>

      {differentShipping ? (
        <Card className="space-y-4">
          <h2 className="font-medium">Lieferadresse</h2>
          <AddressFields
            prefix="shipping"
            value={initial.shippingAddress}
            errors={errors}
            submitted={state.values}
          />
        </Card>
      ) : null}

      <Card>
        <Field label="Notiz (nur intern)" htmlFor="note" error={errors.note}>
          <Textarea
            id="note"
            name="note"
            rows={3}
            defaultValue={state.values?.note ?? initial.note}
          />
        </Field>
      </Card>

      <div className="sticky bottom-20 z-10 flex justify-end md:bottom-4">
        <Button type="submit" disabled={pending} className="w-full shadow-sm sm:w-auto">
          {pending ? "Speichert …" : "Speichern"}
        </Button>
      </div>
    </form>
  );
}
