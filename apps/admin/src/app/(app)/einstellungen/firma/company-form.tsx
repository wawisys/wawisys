"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveCompany } from "./actions";

interface Props {
  initial: Record<string, string>;
  smallBusiness: boolean;
  logoUrl: string | null;
}

export function CompanyForm({ initial, smallBusiness, logoUrl }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCompany, {});
  const errors = state.fieldErrors ?? {};
  const value = (name: string) => state.values?.[name] ?? initial[name] ?? "";

  const text = (name: string, label: string, props: Record<string, string> = {}) => (
    <Field label={label} htmlFor={name} error={errors[name]}>
      <Input
        id={name}
        name={name}
        defaultValue={value(name)}
        aria-invalid={Boolean(errors[name])}
        {...props}
      />
    </Field>
  );

  return (
    <form action={action} className="space-y-8">
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}

      <fieldset className="space-y-4">
        <legend className="mb-2 font-medium">Firma</legend>
        {text("legalName", "Firmenname (wie im Handelsregister)", { autoComplete: "organization" })}
        {text("street", "Straße und Hausnummer", { autoComplete: "address-line1" })}
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr_6rem]">
          {text("postalCode", "PLZ", { autoComplete: "postal-code", inputMode: "numeric" })}
          {text("city", "Ort", { autoComplete: "address-level2" })}
          {text("country", "Land", { autoComplete: "country", maxLength: "2" })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("email", "E-Mail für Kunden", { type: "email", autoComplete: "email" })}
          {text("phone", "Telefon", { type: "tel", autoComplete: "tel" })}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-medium">Steuern</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("vatId", "USt-IdNr.", { placeholder: "DE123456789" })}
          {text("taxNumber", "Steuernummer")}
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="smallBusiness"
            defaultChecked={smallBusiness}
            className="mt-0.5 size-5 accent-brand"
          />
          <span>
            <span className="font-medium">Kleinunternehmer nach § 19 UStG</span>
            <span className="block text-muted">Rechnungen weisen dann keine Umsatzsteuer aus.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-medium">Bankverbindung für Rechnungen</legend>
        {text("bankAccountHolder", "Kontoinhaber")}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          {text("iban", "IBAN", { autoComplete: "off", spellCheck: "false" })}
          {text("bic", "BIC", { autoComplete: "off", spellCheck: "false" })}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-medium">Logo</legend>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- eigenes Upload, kein Next-Image-Loader nötig
          <img
            src={logoUrl}
            alt="Aktuelles Logo"
            className="h-16 w-auto rounded-control border border-border bg-surface p-2"
          />
        ) : null}
        <Field
          label="Neues Logo hochladen"
          htmlFor="logo"
          error={errors.logo}
          hint="PNG, JPG oder WebP, höchstens 2 MB."
        >
          <Input
            id="logo"
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="py-2"
          />
        </Field>
      </fieldset>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Speichern
      </Button>
    </form>
  );
}
