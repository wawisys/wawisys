"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import {
  SUBSCRIPTION_FIELDS,
  SUBSCRIPTION_SOURCES,
  type SubscriptionField,
  type SubscriptionMapping,
} from "@wawisys/import/subscription-fields";
import { Alert, Button, Card } from "@wawisys/ui";
import { previewUmzugAction, startUmzugAction, type UmzugResult } from "./actions";

const FIELD_ORDER = Object.keys(SUBSCRIPTION_FIELDS) as SubscriptionField[];
type Ok = Extract<UmzugResult, { ok: true }>;

/** Abo-Umzug (S9): Datei wählen → Probelauf mit Zuordnung → übernehmen */
export function UmzugForm() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Ok | null>(null);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const send = (action: typeof previewUmzugAction, mapping: SubscriptionMapping | null) => {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    if (mapping) form.set("mapping", JSON.stringify(mapping));
    if (notify) form.set("notify", "on");
    startTransition(async () => {
      setError(null);
      const result = await action(form);
      if (!result.ok) {
        setError(result.error);
        setPreview(null);
      } else setPreview(result);
    });
  };

  const setField = (field: SubscriptionField, value: string) => {
    if (!preview) return;
    const next = { ...preview.mapping };
    if (value === "") delete next[field];
    else next[field] = Number(value);
    send(previewUmzugAction, next);
  };

  if (preview?.done) {
    const r = preview.result;
    return (
      <Card className="space-y-3">
        <Alert tone="success">
          {r.created === 1 ? "1 Abo ist" : `${r.created} Abos sind`} umgezogen
          {r.linkMails > 0
            ? ` – ${r.linkMails === 1 ? "ein Kunde bekommt" : `${r.linkMails} Kunden bekommen`} den Link zum Hinterlegen der Zahlungsart`
            : ""}
          .
        </Alert>
        <Problems preview={preview} title="Nicht übernommen" />
        <div className="flex flex-wrap gap-2">
          <Link
            href="/abos"
            className="inline-flex min-h-11 items-center rounded-button bg-brand px-4 text-sm font-medium text-brand-contrast"
          >
            Zu den Abos
          </Link>
          <Button variant="secondary" onClick={() => setPreview(null)}>
            Weitere Datei
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-3">
        <h2 className="font-medium">1. Export wählen</h2>
        <p className="text-sm text-muted">
          CSV oder Excel aus Seal Subscriptions, Recharge, Appstle oder Stripe (bis 2,5 MB). Nur
          laufende und pausierte Abos ziehen um.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,.xlsx"
          aria-label="Exportdatei"
          onChange={() => send(previewUmzugAction, null)}
          className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-button file:border file:border-border file:bg-surface file:px-4 file:text-sm file:font-medium"
        />
        {pending && !preview ? <p className="text-sm text-muted">Liest die Datei …</p> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </Card>

      {preview ? (
        <>
          <Card className="space-y-4">
            <div>
              <h2 className="font-medium">2. Spalten prüfen</h2>
              <p className="text-sm text-muted">
                {preview.source
                  ? `Erkannt: Export aus ${SUBSCRIPTION_SOURCES[preview.source]}. `
                  : "Quelle nicht erkannt – bitte die Zuordnung prüfen. "}
                Vorschläge sind vorausgewählt; jede Änderung prüft die Datei neu.
              </p>
            </div>
            <details open={Boolean(preview.missing) || !preview.source}>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
                Spalten-Zuordnung
              </summary>
              <div className="grid gap-x-6 gap-y-3 pt-2 sm:grid-cols-2">
                {FIELD_ORDER.map((field) => {
                  const def = SUBSCRIPTION_FIELDS[field];
                  const index = preview.mapping[field];
                  const example =
                    index !== undefined ? preview.sample.find((r) => r[index])?.[index] : undefined;
                  return (
                    <div key={field} className="space-y-1">
                      <label htmlFor={`map-${field}`} className="block text-sm font-medium">
                        {def.label}
                      </label>
                      <select
                        id={`map-${field}`}
                        value={index ?? ""}
                        disabled={pending}
                        onChange={(e) => setField(field, e.target.value)}
                        className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
                      >
                        <option value="">—</option>
                        {preview.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `Spalte ${i + 1}`}
                          </option>
                        ))}
                      </select>
                      <p className="truncate text-xs text-muted">
                        {example ? (
                          <>
                            z. B. <span className="font-mono">{example}</span>
                          </>
                        ) : "hint" in def ? (
                          def.hint
                        ) : (
                          " "
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>
            </details>
          </Card>

          <Card className="space-y-4">
            <h2 className="font-medium">3. Probelauf</h2>
            {preview.missing ? (
              <Alert tone="danger">{preview.missing}</Alert>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ["Ziehen um", preview.result.created],
                    ["Schon übernommen", preview.result.existing],
                    ["Beendet, bleiben weg", preview.skipped],
                    ["Mit Fehler", preview.problemCount],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-control bg-surface-2 p-3">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="font-mono text-2xl font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {preview.result.created > 0 ? (
                  <p className="text-sm text-muted">
                    {preview.result.withMandate > 0
                      ? `${preview.result.withMandate} mit Mollie-Mandat – dort wird wie bisher abgebucht. `
                      : ""}
                    {preview.result.created - preview.result.withMandate > 0
                      ? `${preview.result.created - preview.result.withMandate} ohne Mandat starten mit Rechnung je Lieferung, bis der Kunde seine Zahlungsart hinterlegt.`
                      : ""}
                  </p>
                ) : null}
                <Problems preview={preview} title="Diese Abos werden übersprungen" />
              </>
            )}
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => setNotify(e.target.checked)}
                className="mt-1 size-5"
              />
              <span>
                Kunden per Mail informieren („Abo umgezogen“) – ohne Mandat mit Link zum Hinterlegen
                der Zahlungsart, 7 Tage gültig.{" "}
                <Link
                  href="/einstellungen/abos/mails/subscription_migrated"
                  className="text-brand underline"
                >
                  Text anpassen
                </Link>
              </span>
            </label>
            <Button
              disabled={pending || Boolean(preview.missing) || preview.result.created === 0}
              onClick={() => send(startUmzugAction, preview.mapping)}
            >
              {pending
                ? "Bitte warten …"
                : `${preview.result.created === 1 ? "1 Abo" : `${preview.result.created} Abos`} übernehmen`}
            </Button>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function Problems({ preview, title }: { preview: Ok; title: string }) {
  if (preview.problems.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">
        {title}
        {preview.problemCount > preview.problems.length
          ? ` (die ersten ${preview.problems.length} von ${preview.problemCount})`
          : ""}
        :
      </p>
      <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
        {preview.problems.map((p, i) => (
          <li key={i}>
            {p.row > 0 ? <span className="font-mono text-muted">Zeile {p.row}:</span> : null}{" "}
            {p.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
