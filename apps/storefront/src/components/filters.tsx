"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { formatPrice } from "@wawisys/db/catalog";
import type { Facets, StorefrontSort } from "@wawisys/db";

const SORT_LABELS: Record<StorefrontSort, string> = {
  treffer: "Beste Treffer",
  neu: "Neueste",
  "preis-auf": "Preis aufsteigend",
  "preis-ab": "Preis absteigend",
  name: "Name",
};

export function SortSelect({
  current,
  search = false,
}: {
  current: StorefrontSort;
  /** „Beste Treffer“ gibt es nur bei einer Suche */
  search?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <select
      aria-label="Sortieren"
      value={current}
      onChange={(e) => {
        const next = new URLSearchParams(params);
        next.set("sort", e.target.value);
        // Neue Reihenfolge beginnt vorn
        next.delete("seite");
        router.push(`${pathname}?${next}`, { scroll: false });
      }}
      className="min-h-11 rounded-button border border-border bg-surface px-4 text-sm"
    >
      {Object.entries(SORT_LABELS)
        .filter(([value]) => search || value !== "treffer")
        .map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
    </select>
  );
}

/** Auswahlfeld über der Artikelliste: ein Wert, der in der Adresse landet (Sprint W7) */
export function FilterSelect({
  label,
  param,
  choices,
  selected,
}: {
  label: string;
  param: "modell" | "teil";
  choices: { value: string; name: string; count: number }[];
  selected: string | undefined;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="block min-w-0 space-y-1.5 text-sm">
      <span className="block font-medium">{label}</span>
      <select
        value={selected ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set(param, e.target.value);
          else next.delete(param);
          // Eine neue Auswahl beginnt vorn
          next.delete("seite");
          router.push(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
        }}
        className={`min-h-12 w-full truncate rounded-button border bg-bg px-4 text-base sm:text-sm ${
          selected ? "border-brand font-medium" : "border-border"
        }`}
      >
        <option value="">Alle</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.name} ({c.count})
          </option>
        ))}
      </select>
    </label>
  );
}

interface FilterProps {
  facets: Facets;
  /** Suchtext – bleibt beim Filtern erhalten */
  q?: string;
  current: {
    options: Record<string, string[]>;
    inStockOnly: boolean;
    maxPrice?: number | undefined;
    sort: StorefrontSort;
  };
  activeCount: number;
}

/** Filter als Blatt von unten (Handy) bzw. Dialog (Desktop); Auswahl landet in der URL. */
export function FilterSheet({ facets, q, current, activeCount }: FilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState(current.options);
  const [inStock, setInStock] = useState(current.inStockOnly);
  const maxEuro = Math.ceil(facets.maxPrice / 100);
  const [max, setMax] = useState(current.maxPrice ? current.maxPrice / 100 : maxEuro);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("input, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (facets.options.length === 0 && facets.maxPrice === 0) return null;

  const toggle = (name: string, value: string) =>
    setOptions((o) => {
      const list = o[name] ?? [];
      return {
        ...o,
        [name]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
      };
    });

  function apply(reset = false) {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (current.sort !== "neu") next.set("sort", current.sort);
    if (!reset) {
      for (const [name, values] of Object.entries(options))
        for (const v of values) next.append("opt", `${name}:${v}`);
      if (inStock) next.set("verfuegbar", "1");
      if (max < maxEuro) next.set("max", String(max));
    }
    setOpen(false);
    router.push(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-button border border-border bg-surface px-4 text-sm"
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        Filter{activeCount > 0 ? ` (${activeCount})` : ""}
      </button>
      {open ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
          <button
            type="button"
            aria-label="Schließen"
            className="absolute inset-0 bg-ink/40"
            onClick={() => setOpen(false)}
          />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Filter"
            className="relative max-h-[85svh] w-full max-w-md space-y-6 overflow-y-auto rounded-t-card bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:rounded-card"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Filter</h2>
              <button
                type="button"
                aria-label="Schließen"
                className="inline-flex size-11 items-center justify-center"
                onClick={() => setOpen(false)}
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
            {facets.options.map((option) => (
              <fieldset key={option.name} className="space-y-2">
                <legend className="text-sm font-medium">{option.name}</legend>
                <div className="flex flex-wrap gap-2">
                  {option.values.map((value) => {
                    const active = options[option.name]?.includes(value) ?? false;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggle(option.name, value)}
                        className={`min-h-10 min-w-10 rounded-button border px-3 text-sm ${active ? "border-brand bg-brand text-brand-contrast" : "border-border"}`}
                      >
                        {value}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {maxEuro > 0 ? (
              <label className="block space-y-2 text-sm">
                <span className="flex justify-between font-medium">
                  Preis bis <span className="tabular-nums">{formatPrice(max * 100)}</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={maxEuro}
                  value={max}
                  onChange={(e) => setMax(Number(e.target.value))}
                  className="w-full accent-[var(--color-brand)]"
                />
              </label>
            ) : null}
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) => setInStock(e.target.checked)}
                className="size-5 accent-[var(--color-brand)]"
              />
              Nur sofort lieferbare Artikel
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => apply(true)}
                className="min-h-12 flex-1 rounded-button border border-border text-sm font-medium"
              >
                Zurücksetzen
              </button>
              <button
                type="button"
                onClick={() => apply()}
                className="shop-button min-h-12 flex-[2] rounded-button text-sm font-medium"
              >
                Anzeigen
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
