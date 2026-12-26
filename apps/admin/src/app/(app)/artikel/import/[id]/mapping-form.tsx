"use client";

import { useState, useTransition } from "react";
import { IMPORT_FIELDS, type ImportField, type Mapping } from "@wawisys/import/fields";
import { Alert, Button, Card } from "@wawisys/ui";
import {
  discardImportAction,
  previewImportAction,
  startImportAction,
  type PreviewResult,
} from "../actions";

interface Props {
  jobId: string;
  headers: string[];
  sample: string[][];
  initial: Mapping;
  rowCount: number;
}

const FIELD_ORDER = Object.keys(IMPORT_FIELDS) as ImportField[];

export function MappingForm({ jobId, headers, sample, initial, rowCount }: Props) {
  const [mapping, setMapping] = useState<Mapping>(initial);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (field: ImportField, value: string) => {
    setPreview(null);
    setMapping((m) => {
      const next = { ...m };
      if (value === "") delete next[field];
      else next[field] = Number(value);
      return next;
    });
  };

  const runPreview = () =>
    startTransition(async () => {
      setError(null);
      const result = await previewImportAction(jobId, mapping);
      if ("error" in result) setError(result.error);
      else setPreview(result);
    });

  const start = () =>
    startTransition(async () => {
      const result = await startImportAction(jobId, mapping);
      if (result?.error) setError(result.error);
    });

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">1. Spalten zuordnen</h2>
          <p className="text-sm text-muted">
            Vorschläge sind vorausgewählt. Nicht benötigte Felder bleiben auf „—“.
          </p>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {FIELD_ORDER.map((field) => {
            const def = IMPORT_FIELDS[field];
            const index = mapping[field];
            const example = index !== undefined ? sample.find((r) => r[index])?.[index] : undefined;
            return (
              <div key={field} className="min-w-0 space-y-1">
                <label htmlFor={`map-${field}`} className="block text-sm font-medium">
                  {def.label}
                </label>
                <select
                  id={`map-${field}`}
                  value={index ?? ""}
                  onChange={(e) => set(field, e.target.value)}
                  className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
                >
                  <option value="">—</option>
                  {headers.map((h, i) => (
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
      </Card>

      <Card className="space-y-3 overflow-hidden">
        <h2 className="font-medium">Vorschau der Datei ({rowCount} Zeilen)</h2>
        <div className="-mx-4 overflow-x-auto sm:-mx-6">
          <table className="min-w-full text-xs">
            <thead className="bg-surface-2 text-left text-muted">
              <tr>
                {headers.map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sample.map((row, r) => (
                <tr key={r}>
                  {headers.map((_, i) => (
                    <td key={i} className="max-w-48 truncate whitespace-nowrap px-3 py-2">
                      {row[i]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-medium">2. Probelauf</h2>
        <p className="text-sm text-muted">
          Prüft die ganze Datei mit dieser Zuordnung – es wird nichts gespeichert.
        </p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {preview ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Neue Artikel", preview.toCreate],
                ["Aktualisierte Artikel", preview.toUpdate],
                ["Varianten", preview.variants],
                ["Fehler", preview.errorCount],
              ].map(([label, value]) => (
                <div key={label} className="rounded-control bg-surface-2 p-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="font-mono text-2xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {preview.newSuppliers.length > 0 ? (
              <Alert tone="info">
                {preview.newSuppliers.length === 1
                  ? "Neuer Lieferant wird angelegt: "
                  : "Neue Lieferanten werden angelegt: "}
                {preview.newSuppliers.slice(0, 20).join(", ")}
                {preview.newSuppliers.length > 20
                  ? ` und ${preview.newSuppliers.length - 20} weitere`
                  : ""}
                . Mail und Anschrift trägst du danach unter Einkauf → Lieferanten nach.
              </Alert>
            ) : null}
            {preview.errors.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Diese Zeilen werden übersprungen
                  {preview.errorCount > preview.errors.length
                    ? ` (die ersten ${preview.errors.length})`
                    : ""}
                  :
                </p>
                <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                  {preview.errors.map((e, i) => (
                    <li key={i}>
                      <span className="font-mono text-muted">Zeile {e.line}:</span> {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Alert tone="success">Keine Fehler gefunden.</Alert>
            )}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={pending} onClick={runPreview}>
            {pending && !preview ? "Prüft …" : "Probelauf"}
          </Button>
          <Button disabled={pending || !preview || preview.groups === 0} onClick={start}>
            3. Import starten
          </Button>
          <Button
            variant="ghost"
            className="ml-auto text-muted"
            disabled={pending}
            onClick={() => startTransition(() => discardImportAction(jobId))}
          >
            Verwerfen
          </Button>
        </div>
      </Card>
    </div>
  );
}
