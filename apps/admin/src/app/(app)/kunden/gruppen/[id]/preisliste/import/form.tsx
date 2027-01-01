"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { FileUp } from "lucide-react";
import {
  GROUP_PRICE_FIELDS,
  type GroupPriceField,
  type GroupPriceMapping,
} from "@wawisys/import/group-price-fields";
import { Alert, Button, buttonClass, Card, cn } from "@wawisys/ui";
import {
  importGroupPricesAction,
  previewGroupPricesAction,
  readGroupPriceFileAction,
  type GroupPriceFile,
  type GroupPriceResult,
} from "./actions";

const FIELD_ORDER = Object.keys(GROUP_PRICE_FIELDS) as GroupPriceField[];
const input =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

const rowsText = (n: number) => `${n} ${n === 1 ? "Zeile" : "Zeilen"}`;

export function GroupPriceImportForm({ groupId }: { groupId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<GroupPriceFile | null>(null);
  const [mapping, setMapping] = useState<GroupPriceMapping>({});
  const [preview, setPreview] = useState<GroupPriceResult | null>(null);
  const [done, setDone] = useState<GroupPriceResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const body = (withMapping: boolean) => {
    const form = new FormData();
    form.append("groupId", groupId);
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
      const result = await readGroupPriceFileAction(form);
      if ("error" in result) setError(result.error);
      else {
        setTable(result);
        setMapping(result.mapping);
      }
    });
  };

  const set = (field: GroupPriceField, value: string) => {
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
      const result = await previewGroupPricesAction(body(true));
      if ("error" in result) setError(result.error);
      else setPreview(result);
    });

  const runImport = () =>
    startTransition(async () => {
      setError(null);
      const result = await importGroupPricesAction(body(true));
      if ("error" in result) setError(result.error);
      else setDone(result);
    });

  if (done) {
    return (
      <Card className="space-y-4">
        <Alert tone="success">
          {rowsText(done.changes)} übernommen
          {done.problemCount > 0 ? `, ${rowsText(done.problemCount)} mit Fehlern ausgelassen` : ""}.
        </Alert>
        <Link href={`/kunden/gruppen/${groupId}`} className={buttonClass("primary")}>
          Zur Gruppe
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
                const def = GROUP_PRICE_FIELDS[field];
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
                <dl className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["Werden übernommen", preview.changes],
                      ["Mit Fehlern", preview.problemCount],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-control bg-surface-2 p-3">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="font-mono text-2xl font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {preview.ineffective.length > 0 ? (
                  <Alert tone="info">
                    Nicht günstiger als der normale Preis, wirkt also nicht:{" "}
                    {preview.ineffective.join(", ")}
                  </Alert>
                ) : null}
                {preview.problems.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      Diese Zeilen werden ausgelassen
                      {preview.problems.length < preview.problemCount ? " (Auszug)" : ""}:
                    </p>
                    <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                      {preview.problems.map((p) => (
                        <li key={`${p.line}-${p.message}`}>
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
              <Button type="button" variant="primary" onClick={runPreview} disabled={pending}>
                {pending && !preview ? "Wird geprüft …" : "Probelauf"}
              </Button>
              {preview ? (
                <Button
                  type="button"
                  onClick={runImport}
                  disabled={pending || preview.changes === 0}
                >
                  {pending ? "Wird importiert …" : `${rowsText(preview.changes)} übernehmen`}
                </Button>
              ) : null}
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
