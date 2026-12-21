"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveAccountingAction } from "./actions";

type Chart = "SKR03" | "SKR04";

export interface AccountingValues {
  consultantNumber: string;
  clientNumber: string;
  chart: Chart;
  accountLength: number;
  fiscalYearStart: number;
  debtorMode: "collective" | "customer";
  collectiveDebtor: string;
  revenue: Record<string, string>;
}

const select =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

const MONTHS = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];

const RATES = [
  { key: "19", label: "Erlöse 19 %" },
  { key: "7", label: "Erlöse 7 %" },
  { key: "0", label: "Kleinunternehmer (§ 19 UStG)" },
];

/** Angaben für den DATEV-Export; Erlöskonten-Vorschlag wechselt mit dem Kontenrahmen */
export function AccountingForm({
  values,
  suggestions,
}: {
  values: AccountingValues;
  suggestions: Record<Chart, Record<string, number>>;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAccountingAction, {});
  const [chart, setChart] = useState<Chart>(values.chart);
  const [revenue, setRevenue] = useState(values.revenue);
  const [debtorMode, setDebtorMode] = useState(values.debtorMode);

  function changeChart(next: Chart) {
    // Nur vorgeschlagene Konten mitwechseln, eigene bleiben
    setRevenue((current) =>
      Object.fromEntries(
        RATES.map(({ key }) => [
          key,
          current[key] === String(suggestions[chart][key] ?? "")
            ? String(suggestions[next][key] ?? "")
            : (current[key] ?? ""),
        ]),
      ),
    );
    setChart(next);
  }

  return (
    <form action={action} className="space-y-5">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Beraternummer"
          htmlFor="consultantNumber"
          hint="Vom Steuerberater, 4–7 Ziffern"
        >
          <Input
            id="consultantNumber"
            name="consultantNumber"
            inputMode="numeric"
            required
            defaultValue={values.consultantNumber}
          />
        </Field>
        <Field
          label="Mandantennummer"
          htmlFor="clientNumber"
          hint="Deine Nummer beim Steuerberater"
        >
          <Input
            id="clientNumber"
            name="clientNumber"
            inputMode="numeric"
            required
            defaultValue={values.clientNumber}
          />
        </Field>
        <Field label="Kontenrahmen" htmlFor="chart">
          <select
            id="chart"
            name="chart"
            value={chart}
            onChange={(e) => changeChart(e.target.value as Chart)}
            className={select}
          >
            <option value="SKR03">SKR03</option>
            <option value="SKR04">SKR04</option>
          </select>
        </Field>
        <Field label="Sachkontenlänge" htmlFor="accountLength" hint="Meist 4 Stellen">
          <select
            id="accountLength"
            name="accountLength"
            defaultValue={values.accountLength}
            className={select}
          >
            {[4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n} Stellen
              </option>
            ))}
          </select>
        </Field>
        <Field label="Wirtschaftsjahr beginnt im" htmlFor="fiscalYearStart">
          <select
            id="fiscalYearStart"
            name="fiscalYearStart"
            defaultValue={values.fiscalYearStart}
            className={select}
          >
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Debitor</legend>
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="radio"
            name="debtorMode"
            value="collective"
            checked={debtorMode === "collective"}
            onChange={() => setDebtorMode("collective")}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>
            <span className="font-medium">Sammeldebitor für alle Kunden</span>
            <span className="block text-muted">Üblich im Onlinehandel.</span>
          </span>
        </label>
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="radio"
            name="debtorMode"
            value="customer"
            checked={debtorMode === "customer"}
            onChange={() => setDebtorMode("customer")}
            className="mt-0.5 size-5 shrink-0 accent-brand"
          />
          <span>
            <span className="font-medium">Kundennummer als Debitor</span>
            <span className="block text-muted">
              Kundennummern beginnen bei 10001. Bestellungen ohne Kundenkonto laufen über den
              Sammeldebitor. Nur mit 4-stelligen Sachkonten.
            </span>
          </span>
        </label>
        <Field
          label="Sammeldebitor"
          htmlFor="collectiveDebtor"
          hint="Eine Stelle mehr als die Sachkonten, z. B. 10000"
        >
          <Input
            id="collectiveDebtor"
            name="collectiveDebtor"
            inputMode="numeric"
            required
            defaultValue={values.collectiveDebtor}
          />
        </Field>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Erlöskonten</legend>
        <p className="text-sm text-muted">
          Vorschlag für {chart}. Es sind Automatikkonten: DATEV rechnet die Umsatzsteuer selbst
          heraus. Frag im Zweifel deinen Steuerberater.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {RATES.map(({ key, label }) => (
            <Field key={key} label={label} htmlFor={`revenue${key}`}>
              <Input
                id={`revenue${key}`}
                name={`revenue${key}`}
                inputMode="numeric"
                required
                value={revenue[key] ?? ""}
                onChange={(e) => setRevenue((r) => ({ ...r, [key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? "Speichert …" : "Speichern"}
      </Button>
    </form>
  );
}
