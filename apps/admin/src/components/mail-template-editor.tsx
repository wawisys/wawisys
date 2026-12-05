"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import {
  MAIL_PLACEHOLDERS,
  MAIL_TEMPLATE_LIMITS,
  type MailPlaceholder,
  type MailTemplateText,
} from "@wawisys/db/mail";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";

/*
 * Mailvorlage bearbeiten (S9, Schritt 2; für Bewertungsmails R2): vier Felder, Platzhalter per
 * Knopf an der Stelle des Cursors, Vorschau mit den ungespeicherten Texten und Testmail an die
 * eigene Adresse. Die Server-Aktionen kommen vom Bereich (Abos, Bewertungen) – jeder prüft sein Recht.
 */

export interface MailTemplateState {
  error?: string;
  message?: string;
}

export type MailPreviewResult = { subject: string; html: string } | { error: string };

export interface MailTemplateActions {
  save: (prev: MailTemplateState, form: FormData) => Promise<MailTemplateState>;
  reset: (form: FormData) => Promise<void>;
  preview: (form: FormData) => Promise<MailPreviewResult>;
  test: (form: FormData) => Promise<MailTemplateState>;
}

type FieldKey = keyof MailTemplateText;

const FIELDS: { key: FieldKey; label: string; hint: string; multiline: boolean }[] = [
  { key: "subject", label: "Betreff", hint: "Leer = Standard", multiline: false },
  { key: "heading", label: "Überschrift", hint: "Leer = Standard", multiline: false },
  {
    key: "intro",
    label: "Text am Anfang",
    hint: "Steht vor dem Standardtext, z. B. eine persönliche Anrede",
    multiline: true,
  },
  {
    key: "outro",
    label: "Text am Ende",
    hint: "Steht nach dem Standardtext, z. B. ein Gruß",
    multiline: true,
  },
];

const LIMIT: Record<FieldKey, number> = {
  subject: MAIL_TEMPLATE_LIMITS.subject,
  heading: MAIL_TEMPLATE_LIMITS.heading,
  intro: MAIL_TEMPLATE_LIMITS.text,
  outro: MAIL_TEMPLATE_LIMITS.text,
};

export function MailTemplateEditor({
  mailKey,
  custom,
  initial,
  email,
  actions,
  placeholders,
}: {
  mailKey: string;
  custom: boolean;
  initial: MailTemplateText;
  email: string;
  actions: MailTemplateActions;
  /** Platzhalter, die diese Mail kennt */
  placeholders: MailPlaceholder[];
}) {
  const [values, setValues] = useState<MailTemplateText>(initial);
  const [focus, setFocus] = useState<FieldKey>("intro");
  const refs = useRef<Partial<Record<FieldKey, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const [state, save, saving] = useActionState<MailTemplateState, FormData>(actions.save, {});
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [testState, setTestState] = useState<MailTemplateState>({});
  const [pending, startTransition] = useTransition();

  const formData = () => {
    const form = new FormData();
    form.set("key", mailKey);
    for (const [k, v] of Object.entries(values)) form.set(k, v);
    return form;
  };

  const refresh = () =>
    startTransition(async () => {
      const result = await actions.preview(formData());
      if ("error" in result) {
        setPreviewError(result.error);
      } else {
        setPreviewError(null);
        setPreview(result);
      }
    });

  // Erste Vorschau beim Öffnen
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(refresh, []);

  function insert(p: MailPlaceholder) {
    const el = refs.current[focus];
    const token = `{${p}}`;
    const current = values[focus];
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    const next = `${current.slice(0, start)}${token}${current.slice(end)}`;
    if (next.length > LIMIT[focus]) return;
    setValues({ ...values, [focus]: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <form action={save} className="space-y-4">
          <input type="hidden" name="key" value={mailKey} />
          <Card className="space-y-4">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={`tpl-${f.key}`} hint={f.hint}>
                {f.multiline ? (
                  <Textarea
                    id={`tpl-${f.key}`}
                    name={f.key}
                    rows={4}
                    maxLength={LIMIT[f.key]}
                    value={values[f.key]}
                    ref={(el) => {
                      refs.current[f.key] = el;
                    }}
                    onFocus={() => setFocus(f.key)}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  />
                ) : (
                  <Input
                    id={`tpl-${f.key}`}
                    name={f.key}
                    maxLength={LIMIT[f.key]}
                    value={values[f.key]}
                    ref={(el) => {
                      refs.current[f.key] = el;
                    }}
                    onFocus={() => setFocus(f.key)}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  />
                )}
              </Field>
            ))}
            <div className="space-y-2">
              <p className="text-sm font-medium">
                Platzhalter einfügen{" "}
                <span className="font-normal text-muted">
                  (in „{FIELDS.find((f) => f.key === focus)!.label}“)
                </span>
              </p>
              <ul className="flex flex-wrap gap-2">
                {placeholders.map((p) => (
                  <li key={p}>
                    <button
                      type="button"
                      title={MAIL_PLACEHOLDERS[p]}
                      onClick={() => insert(p)}
                      className="inline-flex min-h-11 items-center rounded-full border border-border px-3 font-mono text-sm hover:bg-bg"
                    >
                      {`{${p}}`}
                    </button>
                  </li>
                ))}
              </ul>
              <details className="text-sm text-muted">
                <summary className="min-h-11 cursor-pointer py-2">
                  Was die Platzhalter zeigen
                </summary>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  {placeholders.map((p) => (
                    <div key={p} className="contents">
                      <dt className="font-mono">{`{${p}}`}</dt>
                      <dd>{MAIL_PLACEHOLDERS[p]}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2">
                  Kennt eine Mail einen Wert nicht (z. B. keine Bestellnummer vor der Lieferung),
                  bleibt die Stelle leer.
                </p>
              </details>
            </div>
          </Card>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Speichert …" : "Speichern"}
            </Button>
            <Button type="button" variant="secondary" onClick={refresh} disabled={pending}>
              {pending ? "Lädt …" : "Vorschau aktualisieren"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                startTransition(async () => setTestState(await actions.test(formData())))
              }
            >
              Testmail an mich
            </Button>
          </div>
          {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
          {state.message ? <Alert tone="success">{state.message}</Alert> : null}
          {testState.error ? <Alert tone="danger">{testState.error}</Alert> : null}
          {testState.message ? <Alert tone="success">{testState.message}</Alert> : null}
        </form>
        {custom ? (
          <form action={actions.reset}>
            <input type="hidden" name="key" value={mailKey} />
            <ConfirmButton
              variant="ghost"
              question="Zurück zum Standardtext? Deine Texte für diese Mail werden gelöscht."
            >
              Standard wiederherstellen
            </ConfirmButton>
          </form>
        ) : null}
        <p className="text-xs text-muted">Die Testmail geht an {email}.</p>
      </div>

      <section aria-label="Vorschau" className="space-y-2">
        <h2 className="font-medium">Vorschau</h2>
        {previewError ? <Alert>{previewError}</Alert> : null}
        {preview ? (
          <>
            <p className="text-sm">
              <span className="text-muted">Betreff: </span>
              {preview.subject}
            </p>
            {/* Mail als eigenes Dokument, ohne Skripte (sandbox) */}
            <iframe
              title="Vorschau der Mail"
              sandbox=""
              srcDoc={preview.html}
              className="h-[36rem] w-full rounded-card border border-border bg-surface"
            />
          </>
        ) : null}
      </section>
    </div>
  );
}
