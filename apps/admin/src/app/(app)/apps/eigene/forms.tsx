"use client";

import { startTransition, useActionState } from "react";
import Link from "next/link";
import { Alert, Button, buttonClass, Field, Input } from "@wawisys/ui";
import {
  createCustomAppAction,
  rotateSecretAction,
  updateCustomAppAction,
  type AppFormState,
  type SecretState,
} from "./actions";

const code = "block break-all rounded-control bg-surface p-2 font-mono text-xs text-text";

export interface AppFormValues {
  id: string;
  name: string;
  redirectUrl: string;
  privacyUrl: string | null;
  scopes: string[];
  webhookUrl: string | null;
  webhookEvents: string[];
  pageUrl: string | null;
  blockUrl: string | null;
}

function Choices({
  legend,
  name,
  options,
  selected,
}: {
  legend: string;
  name: string;
  options: [string, string][];
  selected: string[];
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name={name}
              value={value}
              defaultChecked={selected.includes(value)}
              className="size-5 shrink-0 accent-brand"
            />
            <span className="min-w-0">
              {label} <span className="break-all font-mono text-xs text-muted">{value}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Anlegen (ohne `app`) oder ändern */
export function CustomAppForm({
  app,
  scopes,
  events,
}: {
  app?: AppFormValues;
  scopes: [string, string][];
  events: [string, string][];
}) {
  const [state, action, pending] = useActionState<AppFormState, FormData>(
    app ? updateCustomAppAction : createCustomAppAction,
    {},
  );
  if (state.created) {
    return (
      <div className="space-y-4">
        <Alert tone="success" className="space-y-2">
          <p>
            App angelegt. Kopiere das Client-Geheimnis jetzt – es wird nur dieses eine Mal
            angezeigt.
          </p>
          <p className="text-sm">Client-ID</p>
          <code className={code}>{state.created.clientId}</code>
          <p className="text-sm">Client-Geheimnis</p>
          <code className={code} data-testid="client-secret">
            {state.created.secret}
          </code>
        </Alert>
        <Link href={`/apps/eigene/${state.created.id}`} className={buttonClass("primary")}>
          Weiter zum Installationslink
        </Link>
      </div>
    );
  }
  return (
    <form
      className="space-y-5"
      // Nicht über `action`: React setzt das Formular danach zurück, bei einem Fehler wären alle
      // Eingaben weg
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
    >
      {app ? <input type="hidden" name="id" value={app.id} /> : null}
      <Field
        label="Name"
        htmlFor="app-name"
        hint="Steht auf der Seite, auf der die Firma zustimmt."
      >
        <Input
          id="app-name"
          name="name"
          required
          maxLength={60}
          defaultValue={app?.name}
          placeholder="z. B. Anbindung Kasse"
        />
      </Field>
      <Field
        label="Weiterleitungs-Adresse"
        htmlFor="app-redirect"
        hint="Hierhin geht es nach der Zustimmung mit dem einmaligen Code. Zum Testen geht http://localhost."
      >
        <Input
          id="app-redirect"
          name="redirectUrl"
          type="url"
          required
          defaultValue={app?.redirectUrl}
          placeholder="https://example.com/wawisys/verbunden"
        />
      </Field>
      <Choices
        legend="Berechtigungen"
        name="scopes"
        options={scopes}
        selected={app?.scopes ?? []}
      />
      <Field
        label="Webhook-Adresse"
        htmlFor="app-webhook"
        hint="Für Meldungen an die App. Pflicht, wenn sie Kundendaten sieht: Sie erfährt so, wenn Daten zu löschen sind."
      >
        <Input
          id="app-webhook"
          name="webhookUrl"
          type="url"
          defaultValue={app?.webhookUrl ?? ""}
          placeholder="https://example.com/wawisys/webhook"
        />
      </Field>
      <Choices
        legend="Ereignisse"
        name="events"
        options={events}
        selected={app?.webhookEvents ?? []}
      />
      <Field
        label="Seite in der Verwaltung"
        htmlFor="app-page"
        hint="Nur nötig, wenn die App eine eigene Oberfläche hat. Sie öffnet sich bei der Firma unter „Apps“."
      >
        <Input
          id="app-page"
          name="pageUrl"
          type="url"
          defaultValue={app?.pageUrl ?? ""}
          placeholder="https://example.com/wawisys/seite"
        />
      </Field>
      <Field
        label="Shop-Block"
        htmlFor="app-block"
        hint="Nur nötig, wenn die App etwas auf der Artikelseite im Shop zeigt, z. B. eine Größentabelle. Die Adresse liefert den Inhalt als JSON."
      >
        <Input
          id="app-block"
          name="blockUrl"
          type="url"
          defaultValue={app?.blockUrl ?? ""}
          placeholder="https://example.com/wawisys/block"
        />
      </Field>
      <Field
        label="Datenschutzerklärung"
        htmlFor="app-privacy"
        hint="Pflicht, wenn die App Kundendaten sieht oder einen Shop-Block hat."
      >
        <Input
          id="app-privacy"
          name="privacyUrl"
          type="url"
          defaultValue={app?.privacyUrl ?? ""}
          placeholder="https://example.com/datenschutz"
        />
      </Field>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? (
        <Alert tone="success">
          Gespeichert. Ist die App schon verbunden, gelten die Änderungen dort erst, wenn die Firma
          über den Installationslink neu zustimmt.
        </Alert>
      ) : null}
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {app ? "Speichern" : "App anlegen"}
      </Button>
    </form>
  );
}

export function RotateSecretForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<SecretState, FormData>(rotateSecretAction, {});
  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        if (!window.confirm("Neues Geheimnis erzeugen? Das alte gilt sofort nicht mehr."))
          e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.secret ? (
        <Alert tone="success" className="space-y-2">
          <p>Kopiere das neue Geheimnis jetzt – es wird nur dieses eine Mal angezeigt.</p>
          <code className={code}>{state.secret}</code>
        </Alert>
      ) : null}
      <Button type="submit" variant="secondary" disabled={pending}>
        Neues Geheimnis erzeugen
      </Button>
    </form>
  );
}
