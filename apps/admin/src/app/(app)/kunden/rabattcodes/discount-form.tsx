"use client";

import { useActionState, useState } from "react";
import { formatPriceInput } from "@wawisys/db/shipping";
import { DISCOUNT_KINDS, type DiscountKind } from "@wawisys/db/discounts";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import { saveDiscountCodeAction } from "./actions";

export interface DiscountFormValues {
  id: string;
  code: string;
  kind: DiscountKind;
  value: number;
  minSubtotal: number | null;
  /** Berliner Tage „JJJJ-MM-TT“, Ende einschließlich */
  startsOn: string | null;
  endsOn: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  firstOrderOnly: boolean;
  active: boolean;
  subscriptionScope: "first" | "limited" | "forever";
  subscriptionDeliveries: number | null;
  /** Schon eingelöst: Code, Art und Wert bleiben fest */
  redeemed: boolean;
}

/** Rabattcode anlegen oder (mit `code`) bearbeiten (Sprint P2) */
export function DiscountForm({ code }: { code?: DiscountFormValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDiscountCodeAction, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  const [kind, setKind] = useState<DiscountKind>(
    (v?.kind as DiscountKind | undefined) ?? code?.kind ?? "percent",
  );
  const locked = Boolean(code?.redeemed);
  const [scope, setScope] = useState<DiscountFormValues["subscriptionScope"]>(
    (v?.subscriptionScope as DiscountFormValues["subscriptionScope"] | undefined) ??
      code?.subscriptionScope ??
      "first",
  );
  const text = (name: string, fallback: string) => v?.[name] ?? fallback;

  return (
    <form action={action} className="space-y-6">
      {code ? <input type="hidden" name="id" value={code.id} /> : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {locked ? (
        <Alert tone="info">
          Dieser Code wurde schon eingelöst. Code, Art, Wert und Geltung im Abo bleiben deshalb fest
          – für andere Bedingungen lege einen neuen Code an.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Code"
          htmlFor="code"
          error={errors.code}
          hint="Kunden tippen ihn im Warenkorb ein; Groß- und Kleinschreibung egal."
        >
          <Input
            id="code"
            name="code"
            defaultValue={text("code", code?.code ?? "")}
            readOnly={locked}
            placeholder="WILLKOMMEN10"
            autoCapitalize="characters"
            className="font-mono uppercase"
            required
          />
        </Field>
        <Field label="Art" htmlFor="kind" error={errors.kind}>
          {locked ? <input type="hidden" name="kind" value={kind} /> : null}
          <select
            id="kind"
            name={locked ? undefined : "kind"}
            value={kind}
            disabled={locked}
            onChange={(e) => setKind(e.target.value as DiscountKind)}
            className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
          >
            {Object.entries(DISCOUNT_KINDS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {kind === "percent" ? (
          <Field label="Rabatt in %" htmlFor="percent" error={errors.percent}>
            <Input
              id="percent"
              name="percent"
              inputMode="numeric"
              className="font-mono"
              readOnly={locked}
              defaultValue={text("percent", code?.kind === "percent" ? String(code.value) : "")}
              placeholder="10"
              required
            />
          </Field>
        ) : kind === "amount" ? (
          <Field
            label="Rabatt in €"
            htmlFor="amount"
            error={errors.amount}
            hint="Höchstens bis der Warenwert 0 ist; Versand bleibt."
          >
            <Input
              id="amount"
              name="amount"
              inputMode="decimal"
              className="font-mono"
              readOnly={locked}
              defaultValue={text(
                "amount",
                code?.kind === "amount" ? formatPriceInput(code.value) : "",
              )}
              placeholder="5"
              required
            />
          </Field>
        ) : (
          <p className="self-end pb-3 text-sm text-muted">Der Versand der Bestellung entfällt.</p>
        )}
        <Field
          label="Mindestwarenwert €"
          htmlFor="minSubtotal"
          error={errors.minSubtotal}
          hint="Leer = ohne Mindestwert"
        >
          <Input
            id="minSubtotal"
            name="minSubtotal"
            inputMode="decimal"
            className="font-mono"
            defaultValue={text(
              "minSubtotal",
              code?.minSubtotal != null ? formatPriceInput(code.minSubtotal) : "",
            )}
            placeholder="30"
          />
        </Field>
        <Field label="Gültig ab" htmlFor="startsOn" error={errors.startsOn} hint="Leer = sofort">
          <Input
            id="startsOn"
            name="startsOn"
            type="date"
            defaultValue={text("startsOn", code?.startsOn ?? "")}
          />
        </Field>
        <Field
          label="Gültig bis einschließlich"
          htmlFor="endsOn"
          error={errors.endsOn}
          hint="Leer = ohne Ende"
        >
          <Input
            id="endsOn"
            name="endsOn"
            type="date"
            defaultValue={text("endsOn", code?.endsOn ?? "")}
          />
        </Field>
        <Field
          label="Einlösungen insgesamt"
          htmlFor="usageLimit"
          error={errors.usageLimit}
          hint="Leer = unbegrenzt"
        >
          <Input
            id="usageLimit"
            name="usageLimit"
            inputMode="numeric"
            className="font-mono"
            defaultValue={text("usageLimit", code?.usageLimit?.toString() ?? "")}
          />
        </Field>
        <Field
          label="Einlösungen je Kunde"
          htmlFor="perCustomerLimit"
          error={errors.perCustomerLimit}
          hint="Gezählt nach E-Mail-Adresse. Leer = unbegrenzt"
        >
          <Input
            id="perCustomerLimit"
            name="perCustomerLimit"
            inputMode="numeric"
            className="font-mono"
            defaultValue={text("perCustomerLimit", code?.perCustomerLimit?.toString() ?? "")}
          />
        </Field>
      </div>

      {kind === "percent" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Bei Abos"
            htmlFor="subscriptionScope"
            hint="Gilt der Code auch für die Folgelieferungen eines Abos?"
          >
            {locked ? <input type="hidden" name="subscriptionScope" value={scope} /> : null}
            <select
              id="subscriptionScope"
              name={locked ? undefined : "subscriptionScope"}
              value={scope}
              disabled={locked}
              onChange={(e) => setScope(e.target.value as DiscountFormValues["subscriptionScope"])}
              className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
            >
              <option value="first">Nur die erste Bestellung</option>
              <option value="limited">Die ersten Lieferungen …</option>
              <option value="forever">Jede Lieferung</option>
            </select>
          </Field>
          {scope === "limited" ? (
            <Field
              label="Anzahl Lieferungen"
              htmlFor="subscriptionDeliveries"
              error={errors.subscriptionDeliveries}
              hint="Einschließlich der ersten Bestellung, 2 bis 99."
            >
              <Input
                id="subscriptionDeliveries"
                name="subscriptionDeliveries"
                inputMode="numeric"
                className="font-mono"
                readOnly={locked}
                defaultValue={text(
                  "subscriptionDeliveries",
                  code?.subscriptionDeliveries?.toString() ?? "3",
                )}
                required
              />
            </Field>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-1">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="firstOrderOnly"
            defaultChecked={v ? v.firstOrderOnly === "on" : (code?.firstOrderOnly ?? false)}
            className="size-5 accent-brand"
          />
          Nur für die erste Bestellung eines Kunden
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={v ? v.active === "on" : (code?.active ?? true)}
            className="size-5 accent-brand"
          />
          Aktiv – im Shop einlösbar
        </label>
      </div>
      <p className="text-sm text-muted">
        Ein Code je Bestellung. Er gilt zusätzlich zu Abo- und Mitgliederrabatt und wird auf die
        Positionen verteilt – die Umsatzsteuer sinkt je Steuersatz anteilig.
      </p>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {code ? "Speichern" : "Rabattcode anlegen"}
      </Button>
    </form>
  );
}
