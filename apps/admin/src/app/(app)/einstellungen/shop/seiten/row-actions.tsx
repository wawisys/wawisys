"use client";

import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, MoreHorizontal, Trash2 } from "lucide-react";

const ICON =
  "grid size-11 shrink-0 place-items-center rounded-control text-muted hover:bg-bg disabled:opacity-30";
const ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm hover:bg-bg";

/**
 * Bedienung einer Zeile im Baum: Pfeile (Daumen, Tastatur) und ein Menü für Duplizieren,
 * Ausblenden, Löschen. Ziehen gibt es zusätzlich am Rechner (section-tree.tsx).
 */
export function RowActions({
  label,
  visible,
  first,
  last,
  canDuplicate,
  onMove,
  onDuplicate,
  onToggle,
  onRemove,
}: {
  label: string;
  visible: boolean;
  first: boolean;
  last: boolean;
  canDuplicate: boolean;
  onMove: (by: -1 | 1) => void;
  onDuplicate: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className={ICON}
        disabled={first}
        onClick={() => onMove(-1)}
        aria-label={`${label} nach oben`}
      >
        <ArrowUp aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        className={ICON}
        disabled={last}
        onClick={() => onMove(1)}
        aria-label={`${label} nach unten`}
      >
        <ArrowDown aria-hidden className="size-4" />
      </button>
      <details className="relative">
        <summary className={`${ICON} cursor-pointer list-none`} aria-label={`Mehr zu ${label}`}>
          <MoreHorizontal aria-hidden className="size-4" />
        </summary>
        <div className="absolute right-0 z-10 mt-1 w-48 rounded-card border border-border bg-surface p-1 shadow-lg">
          <button type="button" className={ITEM} disabled={!canDuplicate} onClick={onDuplicate}>
            <Copy aria-hidden className="size-4" /> Duplizieren
          </button>
          <button type="button" className={ITEM} onClick={onToggle}>
            {visible ? (
              <EyeOff aria-hidden className="size-4" />
            ) : (
              <Eye aria-hidden className="size-4" />
            )}
            {visible ? "Ausblenden" : "Einblenden"}
          </button>
          <button type="button" className={`${ITEM} text-danger`} onClick={onRemove}>
            <Trash2 aria-hidden className="size-4" /> Löschen
          </button>
        </div>
      </details>
    </>
  );
}
