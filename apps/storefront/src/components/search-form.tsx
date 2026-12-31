"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { cleanSearch, SEARCH_MAX_LENGTH } from "@wawisys/db/storefront-search";
import type { SuggestResponse } from "@/lib/suggest";
import { cx } from "@/lib/cx";
import { CameraSearch } from "./camera-search";

const WAIT_MS = 180;
const MIN_LENGTH = 2;

/**
 * Suchfeld mit Vorschlägen. Bleibt ein normales Formular (GET), funktioniert also auch ohne
 * JavaScript; die Vorschläge kommen beim Tippen von `<action>/vorschlaege`.
 */
export function SearchForm({
  action,
  q = "",
  autoFocus = false,
  large = false,
  placeholder = "Suchen",
  className = "flex",
  camera = false,
}: {
  action: string;
  q?: string;
  autoFocus?: boolean;
  /** Großes Feld mit beschriftetem Knopf (Abschnitt „Suche“, Suchseite) */
  large?: boolean;
  placeholder?: string;
  className?: string;
  /** Kamera-Knopf für die Herstellernummer (Sprint Q9, nur mit `large`) */
  camera?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState(q);
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<SuggestResponse | null>(null);
  const query = cleanSearch(value);

  useEffect(() => {
    if (!typed || query.length < MIN_LENGTH) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${action}/vorschlaege?q=${encodeURIComponent(query)}`, {
          signal: abort.signal,
        });
        if (!response.ok) return;
        setResult((await response.json()) as SuggestResponse);
        setActive(-1);
      } catch {
        // Abgebrochen oder offline: Enter führt weiter zur Ergebnisseite
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [action, query, typed]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const shown = open && typed && query.length >= MIN_LENGTH && result?.q === query ? result : null;
  const items = shown?.items ?? [];

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape" && shown) {
      e.preventDefault();
      setOpen(false);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length > 0) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      // −1 = Eingabefeld, danach wieder von vorn
      setActive((i) => ((i + 1 + step + items.length + 1) % (items.length + 1)) - 1);
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      window.location.assign(items[active].href);
    }
  }

  return (
    <form
      ref={root}
      action={action}
      role="search"
      data-wws="suche"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      className={cx(
        "relative items-center rounded-button border bg-surface text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand",
        large ? "min-h-14 border-2 border-brand" : "min-h-11 border-border",
        className,
      )}
    >
      <input
        type="search"
        name="q"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setTyped(true);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        maxLength={SEARCH_MAX_LENGTH}
        required
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        placeholder={placeholder}
        aria-label="Artikel suchen"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={items.length > 0}
        aria-controls={`${id}-liste`}
        aria-activedescendant={items[active] ? `${id}-${active}` : undefined}
        className={cx(
          "min-w-0 flex-1 bg-transparent text-base outline-none!",
          large ? "min-h-14 pl-4" : "min-h-11 pl-3 lg:text-sm",
        )}
      />
      {large && camera ? <CameraSearch action={action} /> : null}
      <button
        type="submit"
        aria-label="Suche starten"
        className={
          large
            ? "shop-button m-1 inline-flex min-h-12 shrink-0 items-center gap-2 rounded-button px-4 font-medium sm:px-6"
            : "inline-flex size-11 shrink-0 items-center justify-center"
        }
      >
        <Search aria-hidden className="size-5" />
        {large ? <span className="hidden sm:inline">Suchen</span> : null}
      </button>

      {shown ? (
        <div
          className={cx(
            "absolute top-full z-40 mt-1 max-h-[70vh] overflow-y-auto rounded-card border border-border bg-surface p-2 text-left text-text shadow-lg",
            large ? "inset-x-0" : "right-0 w-96 max-w-[calc(100vw-2rem)]",
          )}
        >
          {shown.corrected ? (
            <p className="px-2 py-1 text-sm text-muted">
              Meintest du <strong className="text-text">{shown.corrected}</strong>?
            </p>
          ) : null}
          <ul id={`${id}-liste`} role="listbox" aria-label="Vorschläge">
            {items.map((item, i) => (
              <li key={item.href} id={`${id}-${i}`} role="option" aria-selected={i === active}>
                <a
                  href={item.href}
                  tabIndex={-1}
                  className={cx(
                    "flex min-h-14 items-center gap-3 rounded-control p-2 hover:bg-surface-2",
                    i === active && "bg-surface-2",
                  )}
                >
                  {item.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.image}
                      alt=""
                      width={44}
                      height={44}
                      className="size-11 shrink-0 rounded-control object-cover"
                    />
                  ) : (
                    <span className="size-11 shrink-0 rounded-control bg-surface-2" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug">{item.title}</span>
                    {item.match ? (
                      <span className="block truncate text-xs text-muted">Nr. {item.match}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{item.price}</span>
                </a>
              </li>
            ))}
          </ul>
          {shown.total > items.length ? (
            <button
              type="submit"
              className="min-h-11 w-full rounded-control px-2 text-left text-sm font-medium text-brand hover:bg-surface-2"
            >
              Alle {shown.total} Treffer zeigen
            </button>
          ) : null}
          {items.length === 0 ? (
            <p role="status" className="px-2 py-3 text-sm text-muted">
              Nichts gefunden. Versuch es mit Gerät und Bauteil oder nur dem Anfang der Nummer.
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
