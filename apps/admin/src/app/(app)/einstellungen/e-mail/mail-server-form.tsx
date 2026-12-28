"use client";

import { startTransition, useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import { checkMailServerAction, saveMailServerAction, type MailServerFormState } from "./actions";

export interface MailServerFormValues {
  host: string;
  port: number;
  username: string;
  hasPassword: boolean;
  fromName: string;
  fromAddress: string;
  dkimSelector: string;
  perHour: number;
}

export function MailServerForm({ initial }: { initial: MailServerFormValues }) {
  const [state, action, pending] = useActionState<MailServerFormState, FormData>(
    saveMailServerAction,
    {},
  );
  return (
    <form
      className="space-y-4"
      // Kein action-Attribut: sonst setzt React die Eingaben nach einem Fehler zurück
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Field label="Server (SMTP)" htmlFor="host" hint="z. B. smtp.ionos.de">
          <Input id="host" name="host" defaultValue={initial.host} required autoComplete="off" />
        </Field>
        <Field label="Port" htmlFor="port" hint="meist 587">
          <Input
            id="port"
            name="port"
            type="number"
            inputMode="numeric"
            defaultValue={initial.port}
            required
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Benutzername" htmlFor="username" hint="meist die Mailadresse">
          <Input
            id="username"
            name="username"
            defaultValue={initial.username}
            required
            autoComplete="off"
          />
        </Field>
        <Field
          label="Passwort"
          htmlFor="password"
          hint={initial.hasPassword ? "Gespeichert – leer lassen, um es zu behalten." : undefined}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required={!initial.hasPassword}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Absendername"
          htmlFor="fromName"
          hint="So steht es im Postfach, z. B. dein Shopname."
        >
          <Input id="fromName" name="fromName" defaultValue={initial.fromName} required />
        </Field>
        <Field label="Absenderadresse" htmlFor="fromAddress" hint="Adresse auf deiner Domain">
          <Input
            id="fromAddress"
            name="fromAddress"
            type="email"
            defaultValue={initial.fromAddress}
            required
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="DKIM-Selektor"
          htmlFor="dkimSelector"
          hint="Steht in der Anleitung deines Anbieters, z. B. „default“ oder „s1“."
        >
          <Input
            id="dkimSelector"
            name="dkimSelector"
            defaultValue={initial.dkimSelector}
            required
          />
        </Field>
        <Field
          label="Mails je Stunde"
          htmlFor="perHour"
          hint="Grenze deines Postfachs – viele Anbieter erlauben 100 bis 500."
        >
          <Input
            id="perHour"
            name="perHour"
            type="number"
            inputMode="numeric"
            defaultValue={initial.perHour}
            required
          />
        </Field>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Speichert …" : "Speichern"}
      </Button>
    </form>
  );
}

export function CheckButton() {
  const [state, action, pending] = useActionState<MailServerFormState, FormData>(
    () => checkMailServerAction(),
    {},
  );
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Prüft …" : "Prüfen und Testmail an mich"}
      </Button>
    </form>
  );
}
