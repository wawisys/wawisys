"use client";

import { useActionState, useState } from "react";
import type { Address } from "@wawisys/db";
import {
  closeAccountAction,
  loginAction,
  passwordAction,
  profileAction,
  requestLinkAction,
  type FormState,
} from "./actions";

/* Formulare im Kundenkonto (Sprint C11) – alle Felder ≥ 44 px hoch */

const INPUT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base aria-invalid:border-danger";
const BUTTON = "shop-button min-h-12 w-full rounded-button font-medium disabled:opacity-60";

function Message({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm font-medium text-danger">
        {state.error}
      </p>
    );
  }
  if (state.notice) {
    return (
      <p role="status" className="text-sm font-medium">
        {state.notice}
      </p>
    );
  }
  return null;
}

function Field({
  name,
  label,
  state,
  ...props
}: {
  name: string;
  label: string;
  state: FormState;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const error = state.fieldErrors?.[name];
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={INPUT}
        {...props}
      />
      {error ? (
        <span id={`${name}-error`} className="block text-xs text-danger">
          {error}
        </span>
      ) : null}
    </label>
  );
}

export function LoginForm({ next }: { next: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="weiter" value={next} /> : null}
      <Field
        name="email"
        label="E-Mail-Adresse"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email ?? ""}
        state={state}
      />
      <Field
        name="password"
        label="Passwort"
        type="password"
        autoComplete="current-password"
        required
        state={state}
      />
      <Message state={state} />
      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? "Einen Moment …" : "Anmelden"}
      </button>
    </form>
  );
}

/** Link per Mail: Konto anlegen, Passwort vergessen oder ohne Passwort anmelden */
export function LinkForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestLinkAction, {});
  if (state.sent) {
    return (
      <section role="status" className="space-y-2 rounded-card border-2 border-brand p-4">
        <h3 className="font-display text-lg font-semibold">Schau in dein Postfach</h3>
        <p className="text-sm">
          Wir haben einen Link an <strong>{state.email}</strong> geschickt. Er gilt 30 Minuten und
          nur einmal. Danach legst du dein Passwort fest – oder änderst es, wenn du es vergessen
          hast.
        </p>
      </section>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field
        name="email"
        label="E-Mail-Adresse"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email ?? ""}
        state={state}
      />
      <Message state={state} />
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-button border border-border font-medium disabled:opacity-60"
      >
        {pending ? "Einen Moment …" : "Link per Mail schicken"}
      </button>
    </form>
  );
}

/** Passwort festlegen (`initial`) oder ändern (mit dem bisherigen, außer direkt nach einem Link) */
export function PasswordForm({
  initial,
  needsCurrent,
  next,
}: {
  initial: boolean;
  needsCurrent: boolean;
  next: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(passwordAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="weiter" value={next} /> : null}
      {/* Für Passwortmanager: zu welchem Konto das Passwort gehört */}
      {needsCurrent ? (
        <Field
          name="current"
          label="Bisheriges Passwort"
          type="password"
          autoComplete="current-password"
          required
          state={state}
        />
      ) : null}
      <Field
        name="password"
        label={initial ? "Passwort" : "Neues Passwort"}
        type="password"
        autoComplete="new-password"
        minLength={10}
        maxLength={128}
        required
        aria-describedby="password-hint"
        state={state}
      />
      <p id="password-hint" className="-mt-2 text-xs text-muted">
        Mindestens 10 Zeichen.
      </p>
      <Field
        name="password2"
        label="Passwort wiederholen"
        type="password"
        autoComplete="new-password"
        required
        state={state}
      />
      <Message state={state} />
      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? "Einen Moment …" : initial ? "Passwort festlegen" : "Passwort ändern"}
      </button>
    </form>
  );
}

function AddressFields({
  prefix,
  address,
  countries,
  state,
}: {
  prefix: "bill" | "ship";
  address: Address | null;
  countries: { code: string; name: string }[];
  state: FormState;
}) {
  const kind = prefix === "ship" ? "shipping" : "billing";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field
          name={`${prefix}Name`}
          label="Vor- und Nachname"
          autoComplete={`${kind} name`}
          defaultValue={address?.name ?? ""}
          state={state}
        />
      </div>
      <div className="sm:col-span-2">
        <Field
          name={`${prefix}Company`}
          label="Firma (optional)"
          autoComplete={`${kind} organization`}
          defaultValue={address?.company ?? ""}
          state={state}
        />
      </div>
      <div className="sm:col-span-2">
        <Field
          name={`${prefix}Street`}
          label="Straße und Hausnummer"
          autoComplete={`${kind} address-line1`}
          defaultValue={address?.street ?? ""}
          state={state}
        />
      </div>
      <div className="sm:col-span-2">
        <Field
          name={`${prefix}Street2`}
          label="Adresszusatz (optional)"
          autoComplete={`${kind} address-line2`}
          defaultValue={address?.street2 ?? ""}
          state={state}
        />
      </div>
      <Field
        name={`${prefix}PostalCode`}
        label="PLZ"
        autoComplete={`${kind} postal-code`}
        inputMode="numeric"
        defaultValue={address?.postalCode ?? ""}
        state={state}
      />
      <Field
        name={`${prefix}City`}
        label="Ort"
        autoComplete={`${kind} address-level2`}
        defaultValue={address?.city ?? ""}
        state={state}
      />
      <label className="block space-y-1 text-sm sm:col-span-2">
        <span>Land</span>
        <select
          name={`${prefix}Country`}
          defaultValue={address?.country ?? countries[0]?.code ?? "DE"}
          autoComplete={`${kind} country`}
          className={INPUT}
        >
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function ProfileForm({
  profile,
  countries,
}: {
  profile: {
    firstName: string;
    lastName: string;
    phone: string | null;
    billingAddress: Address | null;
    shippingAddress: Address | null;
  };
  countries: { code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(profileAction, {});
  const [separate, setSeparate] = useState(Boolean(profile.shippingAddress));
  return (
    <form action={action} className="space-y-6" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          name="firstName"
          label="Vorname"
          autoComplete="given-name"
          defaultValue={profile.firstName}
          state={state}
        />
        <Field
          name="lastName"
          label="Nachname"
          autoComplete="family-name"
          defaultValue={profile.lastName}
          state={state}
        />
        <div className="sm:col-span-2">
          <Field
            name="phone"
            label="Telefon (optional)"
            type="tel"
            autoComplete="tel"
            defaultValue={profile.phone ?? ""}
            state={state}
          />
        </div>
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">Rechnungsadresse</legend>
        <AddressFields
          prefix="bill"
          address={profile.billingAddress}
          countries={countries}
          state={state}
        />
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="separateShipping"
          checked={separate}
          onChange={(e) => setSeparate(e.target.checked)}
          className="size-5"
        />
        Abweichende Lieferadresse
      </label>
      {separate ? (
        <fieldset className="space-y-3">
          <legend className="mb-2 font-medium">Lieferadresse</legend>
          <AddressFields
            prefix="ship"
            address={profile.shippingAddress}
            countries={countries}
            state={state}
          />
        </fieldset>
      ) : null}
      <Message state={state} />
      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? "Einen Moment …" : "Speichern"}
      </button>
    </form>
  );
}

export function CloseAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(closeAccountAction, {});
  return (
    <form action={action} className="space-y-3">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" name="confirm" className="size-5" />
        Ja, ich möchte mein Konto schließen.
      </label>
      <Message state={state} />
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-button border border-danger px-4 text-sm font-medium text-danger disabled:opacity-60"
      >
        Konto schließen
      </button>
    </form>
  );
}
