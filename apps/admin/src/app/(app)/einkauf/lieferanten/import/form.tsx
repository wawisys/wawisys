"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { FileUp } from "lucide-react";
import {
  SUPPLIER_IMPORT_FIELDS,
  type SupplierImportField,
  type SupplierImportMapping,
} from "@wawisys/import/supplier-fields";
import { Alert, Button, buttonClass, Card, cn } from "@wawisys/ui";
import {
  importSuppliersAction,
  previewSupplierImportAction,
  readSupplierFileAction,
  type SupplierFile,
  type SupplierImportResult,
  type SupplierPreview,
} from "./actions";

const FIELD_ORDER = Object.keys(SUPPLIER_IMPORT_FIELDS) as SupplierImportField[];
const input =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

function Names({ names }: { names: string[] }) {
  const shown = names.slice(0, 50);
  return (
    <p className="text-sm text-muted">
      {shown.join(", ")}
      {names.length > shown.length ? ` und ${names.length - shown.length} weitere` : ""}
    </p>
  );
}

export function SupplierImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<SupplierFile | null>(null);
  const [mapping, setMapping] = useState<SupplierImportMapping>({});
  const [preview, setPreview] = useState<SupplierPreview | null>(null);
  const [done, setDone] = useState<SupplierImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const body = (withMapping: boolean) => {
    const form = new FormData();
    if (file) form.append("file", file);
    if (withMapping) form.append("mapping", JSON.stringify(mapping));
    return form;
  };

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setTable(null);
    setPreview(null);
    setDone(null);
    startTransition(async () => {
      setError(null);
      const form = new FormData();
      form.append("file", chosen);
      const result = await readSupplierFileAction(form);
      if ("error" in result) setError(result.error);
      else {
        setTable(result);
        setMapping(result.mapping);
      }
    });
  };

  const set = (field: SupplierImportField, value: string) => {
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
      const result = await previewSupplierImportAction(body(true));
      if ("error" in result) setError(result.error);
      else setPreview(result);
    });

  const runImport = () =>
    startTransition(async () => {
      setError(null);
      const result = await importSuppliersAction(body(true));
      if ("error" in result) setError(result.error);
      else setDone(result);
    });

  if (done) {
    return (
      <Card className="space-y-4">
        <Alert tone="success">
          {done.created} {done.created === 1 ? "Lieferant" : "Lieferanten"} angelegt, {done.updated}{" "}
          ergänzt
          {done.skipped > 0
            ? `, ${done.skipped} ${done.skipped === 1 ? "Zeile" : "Zeilen"} mit Fehlern ausgelassen`
            : ""}
          .
        </Alert>
        <Link href="/einkauf/lieferanten" className={buttonClass("primary")}>
          Zu den Lieferanten
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-3">
        <h2 className="font-medium">1. Datei</h2>
        <label
          className={cn(
            buttonClass(table ? "secondary" : "primary"),
            "cursor-pointer",
            pending && "pointer-events-none opacity-50",
          )}
        >
          <FileUp aria-hidden className="size-4" />
          {file ? `${file.name} – andere Datei wählen` : "CSV- oder Excel-Datei wählen"}
          <input
            type="file"
            accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={pending}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {!table && error ? <Alert tone="danger">{error}</Alert> : null}
      </Card>

      {table ? (
        <>
          <Card className="space-y-4">
            <div>
              <h2 className="font-medium">2. Spalten ({table.rowCount} Zeilen)</h2>
              <p className="text-sm text-muted">
                Vorschläge sind vorausgewählt. Nicht benötigte Felder bleiben auf „—“.
              </p>
            </div>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {FIELD_ORDER.map((field) => {
                const def = SUPPLIER_IMPORT_FIELDS[field];
                const index = mapping[field];
                const example =
                  index !== undefined ? table.sample.find((r) => r[index])?.[index] : undefined;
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
                      {table.headers.map((h, i) => (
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

          <Card className="space-y-4">
            <h2 className="font-medium">3. Probelauf</h2>
            <p className="text-sm text-muted">
              Prüft die ganze Datei – es wird nichts gespeichert.
            </p>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {preview ? (
              <div className="space-y-4">
                <dl className="grid grid-cols-3 gap-3">
                  {(
                    [
                      ["Neu", preview.toCreate.length],
                      ["Ergänzt", preview.toUpdate.length],
                      ["Mit Fehlern", preview.problemCount],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-control bg-surface-2 p-3">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="font-mono text-2xl font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {preview.toCreate.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Werden angelegt:</p>
                    <Names names={preview.toCreate} />
                  </div>
                ) : null}
                {preview.toUpdate.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Gibt es schon – gefüllte Zellen ersetzen:</p>
                    <Names names={preview.toUpdate} />
                  </div>
                ) : null}
                {preview.problems.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      Diese Zeilen werden ausgelassen
                      {preview.problems.length < preview.problemCount ? " (Auszug)" : ""}:
                    </p>
                    <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                      {preview.problems.map((p) => (
                        <li key={p.line}>
                          <span className="font-mono">Zeile {p.line}</span>{" "}
                          <span className="text-muted">· {p.message}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="secondary" onClick={runPreview} disabled={pending}>
                {pending && !preview ? "Wird geprüft …" : "Probelauf"}
              </Button>
              {preview ? (
                <Button
                  type="button"
                  onClick={runImport}
                  disabled={pending || preview.toCreate.length + preview.toUpdate.length === 0}
                >
                  {pending
                    ? "Wird importiert …"
                    : `${preview.toCreate.length + preview.toUpdate.length} Lieferanten übernehmen`}
                </Button>
              ) : null}
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
