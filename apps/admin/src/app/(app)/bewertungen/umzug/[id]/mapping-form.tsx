"use client";

import { useState, useTransition } from "react";
import {
  REVIEW_IMPORT_FIELDS,
  type ReviewImportField,
  type ReviewImportMapping,
} from "@wawisys/import/review-fields";
import { Alert, Button, Card } from "@wawisys/ui";
import {
  discardReviewImportAction,
  previewReviewImportAction,
  startReviewImportAction,
  type ReviewPreview,
} from "../actions";

interface Props {
  jobId: string;
  headers: string[];
  sample: string[][];
  rowCount: number;
  /** Erkannte Quelle, z. B. „Judge.me“ */
  source: string | null;
  initial: ReviewImportMapping;
}

const FIELD_ORDER = Object.keys(REVIEW_IMPORT_FIELDS) as ReviewImportField[];

export function ReviewMappingForm({ jobId, headers, sample, rowCount, source, initial }: Props) {
  const [mapping, setMapping] = useState<ReviewImportMapping>(initial);
  const [importedFrom, setImportedFrom] = useState(source ?? "");
  const [preview, setPreview] = useState<ReviewPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

  const set = (field: ReviewImportField, value: string) => {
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
      const result = await previewReviewImportAction(jobId, mapping);
      if ("error" in result) setError(result.error);
      else setPreview(result);
    });

  const start = () =>
    startTransition(async () => {
      setError(null);
      const result = await startReviewImportAction(jobId, mapping, importedFrom);
      if (result?.error) setError(result.error);
    });

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">1. Herkunft und Spalten</h2>
          <p className="text-sm text-muted">
            {source ? `Erkannt: Export aus ${source}. ` : ""}
            Vorschläge sind vorausgewählt. Nicht benötigte Felder bleiben auf „—“.
          </p>
        </div>
        <label className="block max-w-sm space-y-1">
          <span className="block text-sm font-medium">Übernommen von</span>
          <input
            value={importedFrom}
            onChange={(e) => setImportedFrom(e.target.value)}
            maxLength={40}
            placeholder="z. B. Judge.me"
            className={input}
          />
          <span className="block text-xs text-muted">
            Steht im Shop an jeder übernommenen Bewertung.
          </span>
        </label>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {FIELD_ORDER.map((field) => {
            const def = REVIEW_IMPORT_FIELDS[field];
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
                  className={input}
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
          Prüft die ganze Datei und sucht die Artikel – es wird nichts gespeichert.
        </p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {preview ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Neu", preview.toCreate],
                ["Schon übernommen", preview.existing],
                ["Ohne Artikel", preview.unmatchedCount],
                ["Fotos", preview.photos],
              ].map(([label, value]) => (
                <div key={label} className="rounded-control bg-surface-2 p-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="font-mono text-2xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {preview.skipped > 0 ? (
              <p className="text-sm text-muted">
                {preview.skipped} Bewertungen lagen bei der Quelle im Papierkorb und ziehen nicht
                um.
              </p>
            ) : null}
            {preview.unmatched.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Diese Artikel gibt es hier nicht – ihre Bewertungen werden übersprungen
                  {preview.unmatched.length < preview.unmatchedCount ? " (Auszug)" : ""}:
                </p>
                <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                  {preview.unmatched.map((u) => (
                    <li key={u.key}>
                      <span className="font-mono">{u.key}</span>{" "}
                      <span className="text-muted">
                        · {u.count} {u.count === 1 ? "Bewertung" : "Bewertungen"}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted">
                  Tipp: Artikel anlegen oder SKU bzw. Adresse angleichen und den Probelauf
                  wiederholen. Ein späterer zweiter Import holt die fehlenden nach.
                </p>
              </div>
            ) : null}
            {preview.problems.length > 0 ? (
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Diese Zeilen sind nicht lesbar
                  {preview.problemCount > preview.problems.length
                    ? ` (die ersten ${preview.problems.length} von ${preview.problemCount})`
                    : ""}
                  :
                </p>
                <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                  {preview.problems.map((p, i) => (
                    <li key={i}>
                      <span className="font-mono text-muted">Zeile {p.row}:</span> {p.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {preview.unmatched.length === 0 && preview.problems.length === 0 ? (
              <Alert tone="success">Alle Bewertungen passen zu einem Artikel.</Alert>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={pending} onClick={runPreview}>
            {pending && !preview ? "Prüft …" : "Probelauf"}
          </Button>
          <Button
            disabled={pending || !preview || preview.toCreate === 0 || !importedFrom.trim()}
            onClick={start}
          >
            3. Import starten
          </Button>
          <Button
            variant="ghost"
            className="ml-auto text-muted"
            disabled={pending}
            onClick={() => startTransition(() => discardReviewImportAction(jobId))}
          >
            Verwerfen
          </Button>
        </div>
      </Card>
    </div>
  );
}
