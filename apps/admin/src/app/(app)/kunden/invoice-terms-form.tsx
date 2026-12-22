"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveInvoiceTermsAction, type InvoiceTermsState } from "./actions";

/** Kauf auf Rechnung für einen Kunden (Phase O2): Freigabe, Zahlungsziel, Kreditlimit */
export function InvoiceTermsForm({
  customerId,
  invoiceAllowed,
  paymentTermDays,
  creditLimit,
  defaultTermDays,
  enabled,
  disabled,
}: {
  customerId: string;
  invoiceAllowed: boolean;
  paymentTermDays: number | null;
  /** Euro als Text, z. B. „1.500,00“; leer = ohne */
  creditLimit: string;
  defaultTermDays: number;
  /** Zahlart in den Einstellungen eingeschaltet? */
  enabled: boolean;
  /** Ohne Recht „Kunden bearbeiten“ nur lesen */
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<InvoiceTermsState, FormData>(
    saveInvoiceTermsAction,
    {},
  );
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={customerId} />
      {!enabled ? (
        <Alert tone="info">
          Kauf auf Rechnung ist in den Einstellungen (Zahlung) noch aus – die Freigabe gilt, sobald
          du die Zahlart einschaltest.
        </Alert>
      ) : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="invoiceAllowed"
          defaultChecked={invoiceAllowed}
          disabled={disabled}
          className="size-5 accent-brand"
        />
        Darf auf Rechnung kaufen
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Zahlungsziel"
          htmlFor="paymentTermDays"
          hint={`Tage ab Versand; leer = Standard (${defaultTermDays} Tage)`}
        >
          <Input
            id="paymentTermDays"
            name="paymentTermDays"
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            disabled={disabled}
            defaultValue={paymentTermDays ?? ""}
          />
        </Field>
        <Field
          label="Kreditlimit"
          htmlFor="creditLimit"
          hint="Euro für alle offenen Rechnungen zusammen; leer = ohne"
        >
          <Input
            id="creditLimit"
            name="creditLimit"
            inputMode="decimal"
            disabled={disabled}
            defaultValue={creditLimit}
          />
        </Field>
      </div>
      <p className="text-sm text-muted">
        Im Shop meldet sich der Kunde mit seiner E-Mail-Adresse an (Link per Mail, ohne Passwort).
        Dann steht in der Kasse „Kauf auf Rechnung“ zur Wahl, und die Ware geht vor der Zahlung
        raus.
      </p>
      {disabled ? null : (
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Wird gespeichert …" : "Speichern"}
        </Button>
      )}
    </form>
  );
}
