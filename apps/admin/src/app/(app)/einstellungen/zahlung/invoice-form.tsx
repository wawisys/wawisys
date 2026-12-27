"use client";

import { useActionState } from "react";
import type { InvoiceSettings } from "@wawisys/db";
import { formatPriceInput } from "@wawisys/db/catalog";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { saveInvoiceAction, type InvoiceState } from "./actions";

/** Kauf auf Rechnung (Phase O2): Zahlart, Zahlungsziel und Mahnstufen */
export function InvoiceForm({ settings }: { settings: InvoiceSettings }) {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(saveInvoiceAction, {});
  const number = (name: keyof InvoiceSettings, min: number, max: number) => (
    <Input
      id={`invoice-${name}`}
      name={name}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      required
      defaultValue={Number(settings[name])}
    />
  );
  return (
    <form action={action} className="space-y-4 border-t border-border pt-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">{state.saved}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={settings.enabled}
          className="size-5 accent-brand"
        />
        Kauf auf Rechnung für freigegebene Kunden anbieten
      </label>
      <Field label="Zahlungsziel" htmlFor="invoice-termDays" hint="Tage ab Versand (Standard)">
        {number("termDays", 0, 120)}
      </Field>

      <h3 className="border-t border-border pt-4 font-medium">Mahnwesen</h3>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="autoDunning"
          defaultChecked={settings.autoDunning}
          className="size-5 accent-brand"
        />
        Überfällige Rechnungen automatisch mahnen
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mahnstufen" htmlFor="invoice-levels">
          <select
            id="invoice-levels"
            name="levels"
            defaultValue={String(settings.levels)}
            className="min-h-11 w-full rounded-control border border-border bg-surface px-3"
          >
            <option value="1">1 – nur Zahlungserinnerung</option>
            <option value="2">2 – Erinnerung, letzte Mahnung</option>
            <option value="3">3 – Erinnerung, 1. Mahnung, letzte Mahnung</option>
          </select>
        </Field>
        <Field
          label="Zahlungserinnerung nach"
          htmlFor="invoice-firstDays"
          hint="Tagen über der Fälligkeit"
        >
          {number("firstDays", 1, 60)}
        </Field>
        <Field
          label="Zahlungsfrist je Mahnung"
          htmlFor="invoice-intervalDays"
          hint="Tage; danach kommt die nächste Stufe"
        >
          {number("intervalDays", 3, 30)}
        </Field>
        <Field label="Mahngebühr" htmlFor="invoice-fee" hint="Euro ab der zweiten Stufe; 0 = keine">
          <Input
            id="invoice-fee"
            name="fee"
            inputMode="decimal"
            defaultValue={formatPriceInput(settings.fee)}
          />
        </Field>
      </div>
      <p className="text-sm text-muted">
        Die Zahlungserinnerung ist gebührenfrei. Mahngebühren dürfen bei Verbrauchern nur die
        tatsächlichen Kosten decken (meist 1 bis 3 €); unter Unternehmen gilt bis zu 40 € Pauschale
        (§ 288 Abs. 5 BGB). Jede Mahnung geht als PDF an den Kunden, die letzte zusätzlich als
        Hinweis an dich. Danach geht nichts mehr automatisch – über Mahnbescheid oder Inkasso
        entscheidest du.
      </p>

      <h3 className="border-t border-border pt-4 font-medium">Verzugszinsen</h3>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="interestEnabled"
          defaultChecked={settings.interestEnabled}
          className="size-5 accent-brand"
        />
        Verzugszinsen berechnen
      </label>
      <Field
        label="Basiszinssatz"
        htmlFor="invoice-baseRate"
        hint="Prozent, z. B. 1,27 oder -0,88; ändert sich zum 1. Januar und 1. Juli"
      >
        <Input
          id="invoice-baseRate"
          name="baseRate"
          inputMode="decimal"
          defaultValue={
            settings.baseRate === null
              ? ""
              : (settings.baseRate / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })
          }
          className="max-w-40"
        />
      </Field>
      <p className="text-sm text-muted">
        Zinsen laufen ab dem Tag nach der Zahlungserinnerung auf den offenen Rechnungsbetrag:
        Basiszinssatz plus 5 Prozentpunkte, bei Rechnungen an eine Firma plus 9 (§ 288 BGB). Den
        aktuellen Basiszinssatz veröffentlicht die{" "}
        <a
          href="https://www.bundesbank.de/de/bundesbank/organisation/agb-und-regelungen/basiszinssatz-607820"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Deutsche Bundesbank
        </a>
        ; trag ihn nach jeder Änderung neu ein, er gilt dann für die ganze Laufzeit. Mahnungen
        weisen die Zinsen aus; wie die Mahngebühr sind sie nicht umsatzsteuerbar. Zahlungen tilgen
        zuerst Gebühren, dann Zinsen, dann die Rechnung.
      </p>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Wird gespeichert …" : "Speichern"}
      </Button>
    </form>
  );
}
