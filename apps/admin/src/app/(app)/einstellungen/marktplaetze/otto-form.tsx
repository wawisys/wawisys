"use client";

import { useActionState } from "react";
import type { OttoShippingProfile, ProductSafetyContact } from "@wawisys/db";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveOttoSettingsAction, type PolicyState } from "./actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/**
 * OTTO: Versandprofil und Angaben zur Produktsicherheit (GPSR). OTTO verlangt an jedem Artikel
 * mindestens einen Händler mit Anschrift und E-Mail oder Website – vorbefüllt mit der eigenen Firma.
 */
export function OttoSettingsForm({
  profiles,
  shippingProfileId,
  contact,
}: {
  profiles: OttoShippingProfile[];
  shippingProfileId: string;
  contact: ProductSafetyContact;
}) {
  const [state, action, pending] = useActionState<PolicyState, FormData>(
    saveOttoSettingsAction,
    {},
  );
  return (
    <form action={action} className="space-y-4 border-t border-border pt-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <Field
        label="Versandprofil bei OTTO"
        htmlFor="otto-profile"
        hint="Versandkosten, Bearbeitungs- und Lieferzeit legst du in OTTO Partner Connect an."
      >
        <select
          id="otto-profile"
          name="shippingProfileId"
          required
          defaultValue={shippingProfileId}
          className={SELECT}
        >
          <option value="">Bitte wählen</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="space-y-3">
        <h3 className="font-medium">Produktsicherheit (GPSR)</h3>
        <p className="text-sm text-muted">
          OTTO zeigt an jedem Artikel, wer ihn in der EU verkauft. Den Hersteller kannst du je
          Artikel ergänzen, wenn er ein anderer ist.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Firma" htmlFor="otto-name">
            <Input id="otto-name" name="name" defaultValue={contact.name} maxLength={100} />
          </Field>
          <Field label="Rolle" htmlFor="otto-role">
            <select id="otto-role" name="role" defaultValue={contact.role} className={SELECT}>
              <option value="DISTRIBUTOR">Händler</option>
              <option value="MANUFACTURER">Händler und Hersteller</option>
            </select>
          </Field>
        </div>
        <Field
          label="Anschrift"
          htmlFor="otto-address"
          hint="In einer Zeile: Straße, PLZ, Ort, Land"
        >
          <Input id="otto-address" name="address" defaultValue={contact.address} maxLength={300} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Land (Kürzel)" htmlFor="otto-region">
            <Input
              id="otto-region"
              name="regionCode"
              defaultValue={contact.regionCode}
              maxLength={2}
              autoCapitalize="characters"
            />
          </Field>
          <Field label="Telefon (optional)" htmlFor="otto-phone">
            <Input id="otto-phone" name="phone" defaultValue={contact.phone} maxLength={20} />
          </Field>
          <Field label="E-Mail" htmlFor="otto-email" hint="E-Mail oder Website ist Pflicht">
            <Input
              id="otto-email"
              name="email"
              type="email"
              defaultValue={contact.email}
              maxLength={100}
            />
          </Field>
          <Field label="Website (optional)" htmlFor="otto-url">
            <Input id="otto-url" name="url" type="url" defaultValue={contact.url} maxLength={300} />
          </Field>
        </div>
      </div>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
