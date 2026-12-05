"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../../(auth)/actions";
import {
  connectSendcloudAction,
  saveDhlAction,
  saveSendcloudSettingsAction,
  setZoneShippingOptionAction,
} from "./actions";

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/**
 * Abschicken ohne das automatische Leeren des Formulars (React setzt Felder nach einer Aktion
 * zurück) – sonst wären nach einer Fehlermeldung alle Eingaben weg.
 */
function keepValues(action: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
}

function Messages({ state }: { state: FormState }) {
  return (
    <>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
    </>
  );
}

/** Schlüssel eintragen (neu verbinden oder Schlüssel tauschen) */
export function ConnectSendcloudForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(connectSendcloudAction, {});
  return (
    <form onSubmit={keepValues(action)} className="space-y-4">
      <Messages state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Public Key</span>
          <input
            name="publicKey"
            required
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Secret Key</span>
          <input
            name="secretKey"
            type="password"
            required
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        </label>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Prüft …" : connected ? "Neue Schlüssel speichern" : "Mit Sendcloud verbinden"}
      </Button>
    </form>
  );
}

export function SendcloudSettingsForm({
  senders,
  senderAddressId,
  labelFormat,
  packagingWeight,
  defaultWeight,
}: {
  senders: { id: string; label: string }[];
  senderAddressId: string | null;
  labelFormat: "a4" | "a6";
  packagingWeight: number;
  defaultWeight: number;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveSendcloudSettingsAction,
    {},
  );
  return (
    <form action={action} className="space-y-4">
      <Messages state={state} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Absender</span>
        <select name="senderAddressId" defaultValue={senderAddressId ?? ""} className={field}>
          <option value="">Standard aus Sendcloud</option>
          {senders.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Etikett</span>
          <select name="labelFormat" defaultValue={labelFormat} className={field}>
            <option value="a4">A4 (normaler Drucker)</option>
            <option value="a6">A6 (Etikettendrucker)</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Verpackung (g)</span>
          <input
            name="packagingWeight"
            type="number"
            inputMode="numeric"
            min={0}
            max={100000}
            step={1}
            defaultValue={packagingWeight}
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Standardgewicht (g)</span>
          <input
            name="defaultWeight"
            type="number"
            inputMode="numeric"
            min={1}
            max={1000000}
            step={1}
            defaultValue={defaultWeight}
            className={field}
          />
          <span className="block text-xs text-muted">Für Varianten ohne Gewicht.</span>
        </label>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Speichert …" : "Speichern"}
      </Button>
    </form>
  );
}

/** Standard-Versandart einer Zone */
export function ZoneShippingOptionForm({
  zoneId,
  current,
  options,
}: {
  zoneId: string;
  current: string | null;
  options: { code: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    setZoneShippingOptionAction,
    {},
  );
  return (
    <form action={action} className="space-y-2">
      <Messages state={state} />
      <input type="hidden" name="zoneId" value={zoneId} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Versandart für Etiketten</span>
        <div className="flex flex-wrap gap-2">
          <select name="code" defaultValue={current ?? ""} className={`${field} min-w-0 flex-1`}>
            <option value="">Beim Erstellen wählen</option>
            {options.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={pending}>
            Übernehmen
          </Button>
        </div>
      </label>
    </form>
  );
}

export interface DhlFormValues {
  connected: boolean;
  username: string;
  sandbox: boolean;
  billing: Record<string, string>;
  sender: {
    name: string;
    street: string;
    houseNumber: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
  };
  labelFormat: "a4" | "a6";
  packagingWeight: number;
  defaultWeight: number;
}

/** DHL direkt: Zugang, Abrechnungsnummern, Absender, Testmodus, Etikett und Gewichte */
export function DhlForm({
  values,
  products,
}: {
  values: DhlFormValues;
  products: { code: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDhlAction, {});
  const input = (name: string, label: string, value: string, extra = {}) => (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input name={name} defaultValue={value} className={field} {...extra} />
    </label>
  );
  return (
    <form onSubmit={keepValues(action)} className="space-y-4">
      <Messages state={state} />
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="sandbox"
          defaultChecked={values.sandbox}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          <span className="font-medium">Testmodus (DHL-Sandbox)</span>
          <span className="block text-muted">
            Etiketten entstehen bei DHL zum Ausprobieren – nichts wird verschickt oder berechnet.
          </span>
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("username", "Systembenutzer (Geschäftskundenportal)", values.username, {
          autoComplete: "off",
          spellCheck: false,
        })}
        {input("password", "Passwort", "", {
          type: "password",
          autoComplete: "new-password",
          placeholder: values.connected ? "unverändert" : "",
        })}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Abrechnungsnummern (14 Zeichen)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          {products.map((p) =>
            input(`billing_${p.code}`, p.label, values.billing[p.code] ?? "", {
              inputMode: "numeric",
              maxLength: 20,
              placeholder: "leer = nicht gebucht",
              className: `${field} font-mono`,
            }),
          )}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Absender auf dem Etikett</legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          {input("senderName", "Name oder Firma", values.sender.name)}
          <span />
          {input("senderStreet", "Straße", values.sender.street)}
          {input("senderHouse", "Hausnr.", values.sender.houseNumber)}
          {input("senderPostalCode", "PLZ", values.sender.postalCode, { inputMode: "numeric" })}
          <span />
          {input("senderCity", "Ort", values.sender.city)}
          <span />
          {input("senderEmail", "E-Mail (optional)", values.sender.email, { type: "email" })}
          {input("senderPhone", "Telefon (optional)", values.sender.phone)}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Etikett</span>
          <select name="labelFormat" defaultValue={values.labelFormat} className={field}>
            <option value="a4">A4 (normaler Drucker)</option>
            <option value="a6">100 × 200 mm (Etikettendrucker)</option>
          </select>
        </label>
        {input("packagingWeight", "Verpackung (g)", String(values.packagingWeight), {
          type: "number",
          min: 0,
          max: 100000,
          inputMode: "numeric",
        })}
        {input("defaultWeight", "Standardgewicht (g)", String(values.defaultWeight), {
          type: "number",
          min: 1,
          max: 1000000,
          inputMode: "numeric",
        })}
      </div>
      <Button type="submit" disabled={pending}>
        {pending
          ? "Prüft bei DHL …"
          : values.connected
            ? "Speichern und prüfen"
            : "Mit DHL verbinden"}
      </Button>
    </form>
  );
}
