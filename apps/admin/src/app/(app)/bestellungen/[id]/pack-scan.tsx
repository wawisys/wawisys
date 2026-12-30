"use client";

import { useState } from "react";
import { CheckCircle2, PackageCheck, Plus } from "lucide-react";
import { Alert, Button, cn } from "@wawisys/ui";
import { Scanner, type ScanFeedback } from "@/components/scanner";
import { pickLine } from "@/lib/scan-codes";

export interface PackLine {
  id: string;
  sku: string;
  ean: string | null;
  title: string;
  /** noch zu versenden */
  open: number;
}

/*
 * Packen mit Scanner: Jeder Artikel fürs Paket wird gescannt. Falsche Artikel und zu viele Stück
 * melden sich sofort; sind alle Positionen voll, steht „Alles im Paket“. Gespeichert wird nichts –
 * versendet wird wie immer mit „Als versendet markieren“.
 */
export function PackScan({ lines }: { lines: PackLine[] }) {
  const [active, setActive] = useState(false);
  const [packed, setPacked] = useState<Record<string, number>>({});

  const count = (id: string) => packed[id] ?? 0;
  const add = (line: PackLine): ScanFeedback => {
    const next = count(line.id) + 1;
    if (next > line.open)
      return { tone: "error", text: `Zu viele: ${line.sku} ist schon vollständig (${line.open}).` };
    setPacked((p) => ({ ...p, [line.id]: next }));
    return { tone: "ok", text: `${line.sku} · ${line.title}: ${next} von ${line.open}` };
  };
  const onScan = (code: string): ScanFeedback => {
    const line = pickLine(code, lines, (l) => count(l.id) >= l.open);
    if (!line) return { tone: "error", text: `Gehört nicht zu dieser Bestellung: ${code}` };
    return add(line);
  };

  const total = lines.reduce((s, l) => s + l.open, 0);
  const done = lines.reduce((s, l) => s + Math.min(count(l.id), l.open), 0);
  const complete = total > 0 && done === total;

  if (!active)
    return (
      <Button type="button" variant="secondary" onClick={() => setActive(true)}>
        <PackageCheck aria-hidden className="size-4" />
        Packen mit Scanner
      </Button>
    );
  return (
    <div className="space-y-3 rounded-card border border-border p-3" data-pack-scan="">
      <Scanner onScan={onScan} />
      <ul className="divide-y divide-border text-sm">
        {lines.map((line) => {
          const full = count(line.id) >= line.open;
          return (
            <li key={line.id} className="flex items-center gap-3 py-2" data-pack-line={line.sku}>
              {full ? (
                <CheckCircle2 aria-label="vollständig" className="size-5 shrink-0 text-success" />
              ) : (
                <span className="size-5 shrink-0" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{line.title}</span>
                <span className="font-mono text-muted">{line.sku}</span>
              </span>
              <span className={cn("font-mono", full && "text-success")}>
                {count(line.id)} / {line.open}
              </span>
              {/* Ohne Barcode am Artikel: von Hand abhaken */}
              <Button
                type="button"
                variant="ghost"
                aria-label={`${line.sku} von Hand zählen`}
                disabled={full}
                onClick={() => add(line)}
              >
                <Plus aria-hidden className="size-4" />
              </Button>
            </li>
          );
        })}
      </ul>
      {complete ? (
        <Alert tone="success">Alles im Paket – {total} Stück. Jetzt versenden.</Alert>
      ) : (
        <p className="text-sm text-muted">
          {done} von {total} Stück im Paket.
        </p>
      )}
    </div>
  );
}
