"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Alert, Button, Card, Field, Input, cn } from "@wawisys/ui";
import { Scanner, type ScanFeedback } from "@/components/scanner";
import {
  bookInventoryAction,
  bookScannedReceiptAction,
  lookupCodeAction,
  type ScannedItem,
} from "./scan-actions";

interface Row {
  item: ScannedItem;
  quantity: number;
  batchNumber: string;
  bestBefore: string;
}

export interface WarehouseOption {
  id: string;
  name: string;
  isDefault: boolean;
}

/*
 * Scan-Liste im Lager. „eingang“: frei gelieferte Ware einscannen und einbuchen. „inventur“:
 * Regal durchscannen, jede gezählte Menge mit dem Bestand vergleichen und die Differenzen buchen.
 * Gleicher Artikel nochmal gescannt = eins mehr; die Menge lässt sich auch eintippen.
 */
export function ScanSession({
  mode,
  warehouses,
}: {
  mode: "eingang" | "inventur";
  warehouses: WarehouseOption[];
}) {
  const [warehouseId, setWarehouseId] = useState(
    warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? "",
  );
  const [rows, setRowsState] = useState<Row[]>([]);
  // Der Scanner ruft schneller, als React neu zeichnet – die Liste lebt deshalb auch in der Ref
  const rowsRef = useRef<Row[]>([]);
  const setRows = useCallback((next: Row[] | ((current: Row[]) => Row[])) => {
    const value = typeof next === "function" ? next(rowsRef.current) : next;
    rowsRef.current = value;
    setRowsState(value);
  }, []);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const onScan = useCallback(
    async (code: string): Promise<ScanFeedback> => {
      setResult(null);
      // schon in der Liste? Dann ohne Server eins hochzählen
      const known = rowsRef.current.find(
        (r) =>
          r.item.sku.toLowerCase() === code.toLowerCase() || (r.item.ean && r.item.ean === code),
      );
      let item = known?.item;
      if (!item) {
        const found = await lookupCodeAction(code, warehouseId);
        if (!found.ok) return { tone: "error", text: found.error };
        item = found.item;
      }
      const hit = item;
      const before = rowsRef.current.find((r) => r.item.variantId === hit.variantId);
      const quantity = (before?.quantity ?? 0) + 1;
      const next: Row[] = [
        before ? { ...before, quantity } : { item: hit, quantity, batchNumber: "", bestBefore: "" },
        ...rowsRef.current.filter((r) => r.item.variantId !== hit.variantId),
      ];
      setRows(next);
      const extra =
        mode === "inventur"
          ? ` · Bestand ${hit.onHand}`
          : hit.batchTracked
            ? " · Charge angeben"
            : "";
      return { tone: "ok", text: `${hit.sku} · ${hit.title}: ${quantity}${extra}` };
    },
    [mode, warehouseId, setRows],
  );

  const update = (variantId: string, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((r) => (r.item.variantId === variantId ? { ...r, ...patch } : r)),
    );

  const submit = () =>
    start(async () => {
      const r =
        mode === "eingang"
          ? await bookScannedReceiptAction({
              warehouseId: warehouseId || null,
              note,
              items: rows.map((row) => ({
                variantId: row.item.variantId,
                quantity: row.quantity,
                batchNumber: row.batchNumber,
                bestBefore: row.bestBefore,
              })),
            })
          : await bookInventoryAction({
              warehouseId: warehouseId || null,
              items: rows.map((row) => ({ variantId: row.item.variantId, counted: row.quantity })),
            });
      if (r.ok) {
        setRows([]);
        setNote("");
        setResult({ tone: "success", text: r.text });
      } else setResult({ tone: "danger", text: r.error });
    });

  const total = rows.reduce((sum, r) => sum + r.quantity, 0);
  const differences = rows.filter((r) => r.quantity !== r.item.onHand).length;

  return (
    <div className="space-y-4">
      {warehouses.length > 1 ? (
        <Field
          label={mode === "eingang" ? "Ins Lager" : "Lager"}
          htmlFor="scan-warehouse"
          className="sm:w-72"
        >
          <select
            id="scan-warehouse"
            value={warehouseId}
            disabled={rows.length > 0}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="min-h-11 w-full rounded-control border border-border bg-surface px-3"
          >
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      <Card>
        <Scanner onScan={onScan} />
      </Card>

      {result ? <Alert tone={result.tone}>{result.text}</Alert> : null}

      {rows.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-semibold">
            {mode === "eingang" ? "Eingescannt" : "Gezählt"}: {rows.length} Artikel, {total} Stück
          </h2>
          <ul className="divide-y divide-border" data-scan-rows="">
            {rows.map((row) => {
              const diff = row.quantity - row.item.onHand;
              return (
                <li
                  key={row.item.variantId}
                  className="space-y-2 py-3"
                  data-scan-row={row.item.sku}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{row.item.title}</p>
                      <p className="text-sm text-muted">
                        <span className="font-mono">{row.item.sku}</span>
                        {mode === "inventur" ? (
                          <>
                            {" "}
                            · Bestand {row.item.onHand} ·{" "}
                            <span
                              className={cn(
                                "font-medium",
                                diff === 0 ? "text-success" : "text-warning-text",
                              )}
                            >
                              {diff === 0 ? "stimmt" : `Differenz ${diff > 0 ? "+" : ""}${diff}`}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`${row.item.sku} eins weniger`}
                        onClick={() =>
                          update(row.item.variantId, { quantity: Math.max(0, row.quantity - 1) })
                        }
                      >
                        <Minus aria-hidden className="size-4" />
                      </Button>
                      <Input
                        aria-label={`Menge ${row.item.sku}`}
                        inputMode="numeric"
                        value={String(row.quantity)}
                        onChange={(e) => {
                          const n = Number.parseInt(e.target.value.replace(/\D/g, "") || "0", 10);
                          update(row.item.variantId, { quantity: Math.min(n, 1_000_000) });
                        }}
                        className="w-20 text-right font-mono"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`${row.item.sku} eins mehr`}
                        onClick={() => update(row.item.variantId, { quantity: row.quantity + 1 })}
                      >
                        <Plus aria-hidden className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`${row.item.sku} entfernen`}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((r) => r.item.variantId !== row.item.variantId),
                          )
                        }
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </Button>
                    </div>
                  </div>
                  {mode === "eingang" && row.item.batchTracked ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        aria-label={`Charge für ${row.item.sku}`}
                        placeholder="Charge, z. B. L2412 (Pflicht)"
                        maxLength={40}
                        value={row.batchNumber}
                        onChange={(e) =>
                          update(row.item.variantId, { batchNumber: e.target.value })
                        }
                      />
                      <Input
                        aria-label={`MHD für ${row.item.sku}`}
                        placeholder="MHD, z. B. 31.12.2027"
                        inputMode="numeric"
                        value={row.bestBefore}
                        onChange={(e) => update(row.item.variantId, { bestBefore: e.target.value })}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {mode === "eingang" ? (
            <Field label="Notiz (optional)" htmlFor="scan-note">
              <Input
                id="scan-note"
                value={note}
                maxLength={200}
                placeholder="z. B. Rücksendung Kunde, Lieferung ohne Bestellung"
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          ) : (
            <p className="text-sm text-muted">
              {differences === 0
                ? "Alle gezählten Mengen stimmen mit dem Bestand überein."
                : `${differences} Artikel weichen ab. Übernommen werden nur die gescannten Artikel – alle anderen bleiben, wie sie sind.`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={submit} disabled={pending}>
              {pending
                ? "Bucht …"
                : mode === "eingang"
                  ? `${total} Stück einbuchen`
                  : "Gezählte Mengen übernehmen"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Liste leeren? Gescanntes geht verloren.")) setRows([]);
              }}
            >
              Liste leeren
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
