"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { Input } from "@wawisys/ui";
import { findProductsAction } from "./actions";

type Pick = { id: string; title: string; active: boolean };

const SEARCH_DELAY_MS = 250;
const ICON =
  "grid size-11 shrink-0 place-items-center rounded-control text-muted hover:bg-bg disabled:opacity-30";

/** Artikel wählen: Suche im Titel, gewählte als Liste zum Sortieren und Entfernen */
export function ProductsInput({
  id,
  label,
  hint,
  max,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string | undefined;
  max: number;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [names, setNames] = useState<Record<string, Pick>>({});
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Pick[]>([]);
  const missing = value.filter((v) => !names[v]);

  // Namen der schon gewählten Artikel nachladen
  const missingKey = missing.join(",");
  useEffect(() => {
    if (!missingKey) return;
    void findProductsAction({ ids: missingKey.split(",") }).then((r) => {
      if (r.ok)
        setNames((n) => ({ ...n, ...Object.fromEntries(r.products.map((p) => [p.id, p])) }));
    });
  }, [missingKey]);

  useEffect(() => {
    if (q.trim() === "") return;
    const timer = setTimeout(() => {
      void findProductsAction({ q }).then((r) => r.ok && setHits(r.products));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [q]);

  const add = (p: Pick) => {
    setNames((n) => ({ ...n, [p.id]: p }));
    onChange(max === 1 ? [p.id] : [...value.filter((v) => v !== p.id), p.id].slice(0, max));
    setQ("");
    setHits([]);
  };
  const move = (i: number, by: -1 | 1) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {value.length > 0 ? (
        <ol className="divide-y divide-border rounded-control border border-border">
          {value.map((pid, i) => (
            <li key={pid} className="flex items-center gap-1 pl-3">
              <span
                className={`min-w-0 flex-1 truncate text-sm ${names[pid]?.active === false ? "text-muted" : ""}`}
              >
                {names[pid]?.title ?? "…"}
                {names[pid]?.active === false ? " (inaktiv)" : ""}
              </span>
              {max > 1 ? (
                <>
                  <button
                    type="button"
                    className={ICON}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label="Nach oben"
                  >
                    <ArrowUp aria-hidden className="size-4" />
                  </button>
                  <button
                    type="button"
                    className={ICON}
                    disabled={i === value.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label="Nach unten"
                  >
                    <ArrowDown aria-hidden className="size-4" />
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className={ICON}
                onClick={() => onChange(value.filter((v) => v !== pid))}
                aria-label={`${names[pid]?.title ?? "Artikel"} entfernen`}
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {value.length < max || max === 1 ? (
        <>
          <Input
            id={id}
            type="search"
            placeholder="Artikel suchen …"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q.trim() && hits.length > 0 ? (
            <ul className="max-h-60 overflow-auto rounded-control border border-border">
              {hits.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => add(p)}
                    className="block min-h-11 w-full px-3 text-left text-sm hover:bg-bg"
                  >
                    {p.title}
                    {p.active ? "" : " (inaktiv)"}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
