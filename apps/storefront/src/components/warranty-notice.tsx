"use client";

import { useRef, useState, type MouseEvent } from "react";
import { ShieldCheck, X } from "lucide-react";
import {
  WARRANTY_LABEL,
  WARRANTY_PATH,
  WARRANTY_TEXT,
  WARRANTY_URL,
} from "@wawisys/db/warranty-notice";
import { cx } from "@/lib/cx";
import notice from "@/assets/gesetzliche-gewaehrleistung.svg";

/** Die Mitteilung der EU-Kommission – unverändert, nur als Ganzes größer oder kleiner */
export function WarrantyImage({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG, nichts zu optimieren
    <img
      src={notice.src}
      width={notice.width}
      height={notice.height}
      alt={WARRANTY_TEXT}
      className={cx("h-auto", className)}
    />
  );
}

/** Ziel des QR-Codes zum Anklicken (Leitlinien der Kommission, Abschnitt 2.3) */
export function WarrantyLink() {
  return (
    <a
      href={WARRANTY_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center text-sm text-brand underline"
    >
      europa.eu/youreurope/garantien
    </a>
  );
}

/**
 * Satz „Deine gesetzlichen Gewährleistungsrechte“ auf Produktseite und in der Kasse: Der erste
 * Klick zeigt die vollständige Mitteilung. Ohne JavaScript führt der Link auf die eigene Seite.
 */
export function WarrantyNotice({ base }: { base: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [large, setLarge] = useState(false);

  function show(event: MouseEvent) {
    // Neuer Tab bleibt möglich
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setLarge(false);
    setOpen(true);
    dialog.current?.showModal();
  }

  return (
    <>
      <a
        href={`${base}/${WARRANTY_PATH}`}
        onClick={show}
        aria-haspopup="dialog"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline hover:text-brand"
      >
        <ShieldCheck aria-hidden className="size-5 shrink-0" />
        {WARRANTY_LABEL}
      </a>
      <dialog
        ref={dialog}
        aria-label={WARRANTY_LABEL}
        onClose={() => setOpen(false)}
        // Klick neben den Inhalt trifft das dialog-Element selbst
        onClick={(e) => (e.target === e.currentTarget ? dialog.current?.close() : undefined)}
        className="m-auto max-h-dvh w-full max-w-2xl overflow-auto bg-surface p-0 text-text backdrop:bg-ink/40 md:max-h-[96dvh] md:rounded-card"
      >
        <div className="sticky left-0 top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-surface px-4 py-1">
          <button
            type="button"
            aria-pressed={large}
            onClick={() => setLarge(!large)}
            className="inline-flex min-h-11 items-center text-sm underline md:hidden"
          >
            {large ? "Ganz zeigen" : "Vergrößern"}
          </button>
          <WarrantyLink />
          <button
            type="button"
            aria-label="Schließen"
            onClick={() => dialog.current?.close()}
            className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {/* Erst beim Öffnen laden; `large` für kleine Bildschirme: scrollen statt winziger Schrift */}
        {open ? <WarrantyImage className={large ? "w-[44rem] max-w-none" : "w-full"} /> : null}
      </dialog>
    </>
  );
}
