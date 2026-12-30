"use client";

import { useState } from "react";
import { ScanBarcode } from "lucide-react";
import { Button } from "@wawisys/ui";
import { Scanner, type ScanFeedback } from "@/components/scanner";
import { pickLine } from "@/lib/scan-codes";

export interface ReceiptLine {
  id: string;
  sku: string;
  ean: string | null;
  title: string;
  /** noch offen (bestellt − erhalten) */
  rest: number;
}

/*
 * Wareneingang mit Scanner: Beim Start stehen alle Mengen auf 0, jeder Scan zählt die passende
 * Position eins hoch. Gebucht wird wie immer mit „Wareneingang buchen“ – der Scanner füllt nur die
 * Felder des Formulars (recv-<id>).
 */
export function ReceiptScan({ lines }: { lines: ReceiptLine[] }) {
  const [active, setActive] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const field = (id: string) => document.getElementById(`recv-${id}`) as HTMLInputElement | null;

  const begin = () => {
    for (const line of lines) {
      const el = field(line.id);
      if (el && !el.disabled) el.value = "0";
    }
    setCounts({});
    setActive(true);
  };

  const onScan = (code: string): ScanFeedback => {
    const line = pickLine(code, lines, (l) => (counts[l.id] ?? 0) >= l.rest);
    if (!line) return { tone: "error", text: `Nicht in dieser Bestellung: ${code}` };
    const el = field(line.id);
    if (!el || el.disabled)
      return { tone: "error", text: `${line.sku}: ohne Artikel, nicht buchbar` };
    const next = (counts[line.id] ?? 0) + 1;
    el.value = String(next);
    setCounts((c) => ({ ...c, [line.id]: next }));
    const more = next > line.rest ? " – mehr als bestellt" : "";
    return { tone: "ok", text: `${line.sku} · ${line.title}: ${next} von ${line.rest}${more}` };
  };

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  if (!active)
    return (
      <Button type="button" variant="secondary" onClick={begin}>
        <ScanBarcode aria-hidden className="size-4" />
        Mit Scanner zählen
      </Button>
    );
  return (
    <div className="space-y-2 rounded-card border border-border p-3" data-receipt-scan="">
      <p className="text-sm text-muted">
        Alle Mengen stehen auf 0. Scanne jedes Stück einzeln – mit Handscanner oder Kamera. Danach
        unten „Wareneingang buchen“.
      </p>
      <Scanner onScan={onScan} />
      <p className="text-sm">
        Gescannt: <span className="font-semibold">{total}</span> Stück
      </p>
    </div>
  );
}
