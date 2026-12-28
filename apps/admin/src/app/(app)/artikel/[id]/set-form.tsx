"use client";

import { useActionState, useState } from "react";
import { Button, Input } from "@wawisys/ui";
import { saveSetAction, type SetState } from "./set-actions";

/*
 * Set (Phase J) im Artikel: Schalter „ist ein Set“ und der Inhalt mit Mengen.
 * Seit J3 hat jede Variante eines Sets ihre eigene Liste; „Inhalt von … übernehmen“ kopiert
 * die Liste einer anderen Variante. Varianten ohne Inhalt sind nicht bestellbar.
 * Fertigung: „Vorproduziert“ macht den Inhalt zum Rezept – eigener Bestand, gefertigt wird im Lager.
 */

const SELECT =
  "min-h-11 w-full min-w-0 rounded-control border border-border bg-surface px-3 py-2 text-base";

interface Row {
  variantId: string;
  quantity: string;
}

interface SetVariant {
  id: string;
  /** Name der Variante; null bei einem Artikel ohne Varianten */
  label: string | null;
  /** Bisheriger Inhalt */
  items: { variantId: string; quantity: number }[];
}

interface Props {
  productId: string;
  /** Set oder vorproduziert */
  isSet: boolean;
  /** Vorproduziert (Fertigung): eigener Bestand, Inhalt = Rezept */
  assembled: boolean;
  variants: SetVariant[];
  /** Wählbare Artikel (keine Sets, Boxen, Artikel ohne Versand) */
  candidates: { variantId: string; title: string; sku: string }[];
  maxRows: number;
}

/** Eine leere Zeile mehr als belegt, mindestens drei, höchstens maxRows */
function padded(items: Row[], maxRows: number): Row[] {
  const length = Math.min(Math.max(items.length + 1, 3), maxRows);
  return Array.from({ length }, (_, i) => items[i] ?? { variantId: "", quantity: "1" });
}

const EMPTY: Row[] = [];

export function SetForm(props: Props) {
  const [state, action, pending] = useActionState<SetState, FormData>(saveSetAction, {});
  const [isSet, setIsSet] = useState(props.isSet);
  const [assembled, setAssembled] = useState(props.assembled);
  const [lists, setLists] = useState<Record<string, Row[]>>(() =>
    Object.fromEntries(
      props.variants.map((v) => [
        v.id,
        padded(
          v.items.map((i) => ({ variantId: i.variantId, quantity: String(i.quantity) })),
          props.maxRows,
        ),
      ]),
    ),
  );
  const [copyFrom, setCopyFrom] = useState<Record<string, string>>({});

  // Neue Varianten (nach dem Speichern des Artikels) starten leer
  const rowsOf = (all: Record<string, Row[]>, id: string) =>
    all[id] ?? padded(EMPTY, props.maxRows);

  function update(setVariant: string, index: number, patch: Partial<Row>) {
    setLists((all) => ({
      ...all,
      [setVariant]: rowsOf(all, setVariant).map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function copy(target: string) {
    const source = copyFrom[target] ?? props.variants.find((v) => v.id !== target)?.id;
    if (!source) return;
    setLists((all) => ({
      ...all,
      [target]: padded(
        rowsOf(all, source).filter((r) => r.variantId),
        props.maxRows,
      ),
    }));
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="productId" value={props.productId} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="isSet"
          checked={isSet}
          onChange={(e) => setIsSet(e.target.checked)}
          className="size-5"
        />
        <span>
          <span className="block font-medium">Dieser Artikel ist ein Set</span>
          <span className="block text-muted">
            Ein Artikel mit eigenem Preis aus anderen Artikeln.
            {props.variants.length > 1 ? " Jede Variante bekommt ihren eigenen Inhalt." : ""}
          </span>
        </span>
      </label>
      {isSet ? (
        <fieldset className="space-y-1">
          <legend className="sr-only">Bestand des Sets</legend>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input
              type="radio"
              name="mode"
              value="set"
              checked={!assembled}
              onChange={() => setAssembled(false)}
              className="mt-0.5 size-5 accent-brand"
            />
            <span>
              <span className="block font-medium">Aus den Inhalten</span>
              <span className="block text-muted">
                Kein eigener Bestand: lieferbar, solange alle Inhalte da sind; verkauft und
                storniert werden die Inhalte.
              </span>
            </span>
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input
              type="radio"
              name="mode"
              value="assembled"
              checked={assembled}
              onChange={() => setAssembled(true)}
              className="mt-0.5 size-5 accent-brand"
            />
            <span>
              <span className="block font-medium">Vorproduziert (eigener Bestand)</span>
              <span className="block text-muted">
                Der Inhalt ist das Rezept: Im Lager wird gefertigt und zerlegt, verkauft wird nur
                Gefertigtes – z. B. gepackte Geschenkkörbe.
              </span>
            </span>
          </label>
        </fieldset>
      ) : null}
      {isSet ? (
        <div className="space-y-5">
          {props.variants.map((v, k) => {
            const rows = rowsOf(lists, v.id);
            const others = props.variants.filter((o) => o.id !== v.id);
            return (
              <fieldset key={v.id} className="space-y-2">
                <input type="hidden" name="setVariant" value={v.id} />
                {v.label ? <legend className="text-sm font-medium">{v.label}</legend> : null}
                {rows.map((row, i) => (
                  <div key={i} className="grid grid-cols-[1fr_5rem] gap-2">
                    <select
                      name={`variant${k}_${i}`}
                      aria-label={v.label ? `${v.label}: Inhalt ${i + 1}` : `Inhalt ${i + 1}`}
                      value={row.variantId}
                      onChange={(e) => update(v.id, i, { variantId: e.target.value })}
                      className={SELECT}
                    >
                      <option value="">–</option>
                      {props.candidates.map((c) => (
                        <option key={c.variantId} value={c.variantId}>
                          {c.title} · {c.sku}
                        </option>
                      ))}
                    </select>
                    <Input
                      name={`quantity${k}_${i}`}
                      aria-label={v.label ? `${v.label}: Menge ${i + 1}` : `Menge ${i + 1}`}
                      inputMode="numeric"
                      className="font-mono"
                      value={row.quantity}
                      onChange={(e) => update(v.id, i, { quantity: e.target.value })}
                    />
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  {rows.length < props.maxRows ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        setLists((all) => ({
                          ...all,
                          [v.id]: [...rowsOf(all, v.id), { variantId: "", quantity: "1" }],
                        }))
                      }
                    >
                      Weitere Zeile
                    </Button>
                  ) : null}
                  {others.length > 0 ? (
                    <>
                      {others.length > 1 ? (
                        <select
                          aria-label={`${v.label}: Inhalt übernehmen von`}
                          value={copyFrom[v.id] ?? others[0]!.id}
                          onChange={(e) => setCopyFrom({ ...copyFrom, [v.id]: e.target.value })}
                          className={`${SELECT} w-auto`}
                        >
                          {others.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <Button type="button" variant="ghost" onClick={() => copy(v.id)}>
                        {others.length > 1
                          ? "Inhalt übernehmen"
                          : `Inhalt von ${others[0]!.label} übernehmen`}
                      </Button>
                    </>
                  ) : null}
                </div>
              </fieldset>
            );
          })}
          <p className="text-xs text-muted">
            Leere Zeilen werden übergangen.
            {props.variants.length > 1
              ? " Eine Variante ohne Inhalt ist im Shop nicht bestellbar."
              : ""}
          </p>
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : state.notice ? (
        <p role="status" className="text-sm text-success">
          {state.notice}
        </p>
      ) : null}
      {isSet || props.isSet ? (
        <Button type="submit" variant="secondary" disabled={pending}>
          {isSet ? "Set speichern" : "Kein Set mehr"}
        </Button>
      ) : null}
    </form>
  );
}
