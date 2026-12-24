"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, X } from "lucide-react";
import { formatBestBefore } from "@wawisys/db/batches";
import { Alert, Button, buttonClass, cn, Input } from "@wawisys/ui";
import { bookStockAction, transferStockAction } from "@/app/(app)/lager/actions";
import { STOCK_REASON_LABELS } from "@/app/(app)/lager/rules";

export interface StockTarget {
  variantId: string;
  title: string;
  /** z. B. „M / Blau“, leer bei Artikeln ohne Varianten */
  label: string;
  sku: string;
  onHand: number;
  /**
   * Alle Lager mit dem Bestand dieser Variante, Standard zuerst. Ab zwei Lagern wählt man das
   * Lager und kann umbuchen.
   */
  stocks?: { id: string; name: string; onHand: number }[];
  /** Chargenpflicht (M2): Zugänge nur mit Charge und MHD */
  batchTracked?: boolean;
  /** Chargen mit Bestand – für Abgänge aus einer bestimmten Charge */
  batches?: {
    id: string;
    warehouseId: string;
    number: string;
    bestBefore: string | null;
    onHand: number;
  }[];
}

const REASONS = ["receipt", "correction", "shrinkage", "transfer"] as const;
type Reason = (typeof REASONS)[number];

const HINTS: Record<Reason, string> = {
  receipt: "Ware ist angekommen.",
  correction: "Bestand nach Inventur anpassen – mehr oder weniger.",
  shrinkage: "Bruch, Verlust oder Eigenbedarf.",
  transfer: "Ware von einem Lager ins andere bringen.",
};

const SELECT =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/**
 * „Bestand buchen“: am Handy als Blatt von unten (Daumen erreichen alles), ab md als Dialog.
 * Rechnet „Bestand danach“ mit; gebucht wird über das Journal (bookStockAction).
 */
export function StockSheet({ target, onClose }: { target: StockTarget; onClose: () => void }) {
  const router = useRouter();
  const titleId = useId();
  const [reason, setReason] = useState<Reason>("receipt");
  const [amount, setAmount] = useState(1);
  const [note, setNote] = useState("");
  const stocks = target.stocks ?? [];
  const multi = stocks.length > 1;
  const [warehouseId, setWarehouseId] = useState(stocks[0]?.id ?? "");
  const [toWarehouseId, setToWarehouseId] = useState(stocks[1]?.id ?? "");
  const [batchNumber, setBatchNumber] = useState("");
  const [bestBefore, setBestBefore] = useState("");
  const [batchId, setBatchId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  // Aktuelle onClose ohne den Effekt neu zu starten (sonst springt der Fokus bei jeder Eingabe)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("button[aria-pressed]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Wareneingang/Schwund/Umbuchung: Menge immer positiv, Korrektur mit Vorzeichen
  const delta =
    reason === "receipt"
      ? Math.abs(amount)
      : reason === "shrinkage" || reason === "transfer"
        ? -Math.abs(amount)
        : amount;
  // Mit mehreren Lagern rechnet „jetzt/danach“ im gewählten (Ausgangs-)Lager
  const now = multi ? (stocks.find((w) => w.id === warehouseId)?.onHand ?? 0) : target.onHand;
  const after = now + delta;
  // Chargen (M2): Zugang mit Nummer und MHD, Abgang wahlweise aus einer bestimmten Charge
  const incoming = delta > 0;
  const askBatch = incoming && Boolean(target.batchTracked);
  const fromWarehouse = multi ? warehouseId : (stocks[0]?.id ?? "");
  const pickable = (target.batches ?? []).filter(
    (b) => b.onHand > 0 && (!fromWarehouse || b.warehouseId === fromWarehouse),
  );
  const invalid =
    delta === 0 ||
    after < 0 ||
    !Number.isInteger(amount) ||
    (reason === "transfer" && (!toWarehouseId || toWarehouseId === warehouseId)) ||
    (askBatch && reason === "receipt" && !batchNumber.trim());

  function choose(next: Reason) {
    setReason(next);
    setError(null);
    if (next !== "correction") setAmount((a) => Math.abs(a) || 1);
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result =
        reason === "transfer"
          ? await transferStockAction({
              variantId: target.variantId,
              fromWarehouseId: warehouseId,
              toWarehouseId,
              quantity: Math.abs(amount),
              note,
              batchId: batchId || null,
            })
          : await bookStockAction({
              variantId: target.variantId,
              reason,
              amount,
              note,
              warehouseId: multi ? warehouseId : null,
              batchNumber: askBatch ? batchNumber : "",
              bestBefore: askBatch ? bestBefore : "",
              batchId: !incoming && batchId ? batchId : null,
            });
      if (!result.ok) return setError(result.error);
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
      <button
        type="button"
        aria-label="Schließen"
        className="absolute inset-0 bg-ink/40"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md space-y-5 rounded-t-card bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lg md:rounded-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold">
              Bestand buchen
            </h2>
            <p className="truncate text-sm text-muted">
              {target.title}
              {target.label ? ` · ${target.label}` : ""} ·{" "}
              <span className="font-mono">{target.sku}</span>
            </p>
          </div>
          <button
            type="button"
            aria-label="Schließen"
            className={buttonClass("ghost", "min-h-9 px-2")}
            onClick={onClose}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Grund</legend>
          <div className="flex flex-wrap gap-2">
            {REASONS.filter((r) => r !== "transfer" || multi).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reason === r}
                onClick={() => choose(r)}
                className={cn(
                  "min-h-10 rounded-full border px-4 text-sm",
                  reason === r
                    ? "border-brand bg-brand-soft font-medium text-brand"
                    : "border-border",
                )}
              >
                {STOCK_REASON_LABELS[r]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{HINTS[reason]}</p>
        </fieldset>

        {multi ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                {reason === "transfer" ? "Von Lager" : "Lager"}
              </span>
              <select
                value={warehouseId}
                onChange={(e) => {
                  const next = e.target.value;
                  setWarehouseId(next);
                  // Ziel darf nicht dasselbe Lager sein
                  if (next === toWarehouseId)
                    setToWarehouseId(stocks.find((w) => w.id !== next)?.id ?? "");
                }}
                className={SELECT}
              >
                {stocks.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.onHand})
                  </option>
                ))}
              </select>
            </label>
            {reason === "transfer" ? (
              <label className="block space-y-1">
                <span className="text-sm font-medium">Nach Lager</span>
                <select
                  value={toWarehouseId}
                  onChange={(e) => setToWarehouseId(e.target.value)}
                  className={SELECT}
                >
                  {stocks
                    .filter((w) => w.id !== warehouseId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.onHand})
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
          </div>
        ) : null}

        <div>
          <label htmlFor={`${titleId}-amount`} className="mb-2 block text-sm font-medium">
            {reason === "correction" ? "Änderung (+ oder −)" : "Menge"}
          </label>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              aria-label="Weniger"
              className="size-12 px-0"
              onClick={() =>
                setAmount((a) => (reason === "correction" ? a - 1 : Math.max(1, a - 1)))
              }
            >
              <Minus aria-hidden className="size-5" />
            </Button>
            <Input
              id={`${titleId}-amount`}
              type="number"
              inputMode="numeric"
              step={1}
              min={reason === "correction" ? undefined : 1}
              value={Number.isNaN(amount) ? "" : amount}
              onChange={(e) => setAmount(e.target.valueAsNumber)}
              className="h-12 text-center font-mono text-lg"
            />
            <Button
              variant="secondary"
              aria-label="Mehr"
              className="size-12 px-0"
              onClick={() => setAmount((a) => (Number.isNaN(a) ? 1 : a + 1))}
            >
              <Plus aria-hidden className="size-5" />
            </Button>
          </div>
        </div>

        {askBatch ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                Charge{reason === "receipt" ? "" : " (optional)"}
              </span>
              <Input
                value={batchNumber}
                maxLength={40}
                autoComplete="off"
                placeholder="z. B. L2412"
                onChange={(e) => setBatchNumber(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">MHD</span>
              <Input
                value={bestBefore}
                inputMode="numeric"
                autoComplete="off"
                placeholder="31.12.2027"
                onChange={(e) => setBestBefore(e.target.value)}
              />
            </label>
          </div>
        ) : null}
        {!incoming && pickable.length > 0 ? (
          <label className="block space-y-1">
            <span className="text-sm font-medium">Charge</span>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className={SELECT}>
              <option value="">Automatisch – früheste MHD zuerst</option>
              {pickable.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.number} · {formatBestBefore(b.bestBefore)} ({b.onHand})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-center justify-between rounded-control bg-surface-2 px-4 py-3">
          <span className="text-sm text-muted">
            {multi
              ? `${stocks.find((w) => w.id === warehouseId)?.name ?? "Lager"} jetzt`
              : "Bestand jetzt"}{" "}
            <span className="font-mono text-text">{now}</span>
          </span>
          <span className="text-sm">
            danach{" "}
            <span
              className={cn(
                "font-mono text-lg font-semibold",
                after < 0 ? "text-danger" : "text-text",
              )}
            >
              {Number.isFinite(after) ? after : "–"}
            </span>
          </span>
        </div>

        <Input
          aria-label="Notiz (optional)"
          placeholder="Notiz (optional), z. B. Lieferschein-Nr."
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />

        {error ? <Alert tone="danger">{error}</Alert> : null}
        {after < 0 ? <Alert tone="danger">So viel ist nicht auf Lager.</Alert> : null}

        <Button className="w-full" disabled={invalid || pending} onClick={submit}>
          {pending
            ? "Bucht …"
            : reason === "transfer"
              ? "Umbuchen"
              : `${STOCK_REASON_LABELS[reason]} buchen`}
        </Button>
      </div>
    </div>
  );
}

/** Knopf „Buchen“, der das Blatt öffnet. */
export function StockButton({ target, className }: { target: StockTarget; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className={className} onClick={() => setOpen(true)}>
        Buchen
      </Button>
      {open ? <StockSheet target={target} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
