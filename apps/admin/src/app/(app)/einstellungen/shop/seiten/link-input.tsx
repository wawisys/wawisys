"use client";

import { useEffect, useState } from "react";
import { Input } from "@wawisys/ui";
import { findProductsAction } from "./actions";
import { useEditorData } from "./editor-data";

const SEARCH_DELAY_MS = 250;
const MAX_SUGGESTIONS = 8;

/**
 * Linkziel: eigene Seiten, Kategorien und Artikel zum Antippen, oder eine Adresse von Hand
 * (geprüft wird beim Speichern, safeHref).
 */
export function LinkInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { links } = useEditorData();
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<{ label: string; href: string }[]>([]);
  const q = value.trim().toLowerCase();
  const searching = open && q.length >= 2 && !q.startsWith("/") && !q.startsWith("http");

  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => {
      void findProductsAction({ q }).then(
        (r) =>
          r.ok &&
          setProducts(
            r.products
              .filter((p) => p.active)
              .map((p) => ({ label: `Artikel: ${p.title}`, href: `/produkt/${p.slug}` })),
          ),
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [q, searching]);

  const suggestions = [
    ...links.filter((l) => !q || l.label.toLowerCase().includes(q) || l.href.includes(q)),
    ...(searching ? products : []),
  ].slice(0, MAX_SUGGESTIONS);

  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        maxLength={500}
        placeholder="Seite suchen oder https://…"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => onChange(e.target.value)}
      />
      {open && suggestions.length > 0 ? (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-control border border-border bg-surface shadow-lg">
          {suggestions.map((s) => (
            <li key={s.href}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(s.href);
                  setOpen(false);
                }}
                className="block min-h-11 w-full px-3 text-left text-sm hover:bg-bg"
              >
                {s.label}
                <span className="block text-xs text-muted">{s.href}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
