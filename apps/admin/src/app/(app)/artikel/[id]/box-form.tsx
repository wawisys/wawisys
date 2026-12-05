"use client";

import { useActionState, useState } from "react";
import { Button, Field, Input } from "@wawisys/ui";
import { saveBoxAction, saveBoxMonthAction, type BoxState } from "./box-actions";

/* Abo-Box (S7) im Artikel: Art der Box und – bei kuratierten – der Inhalt je Monat. */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";
const ROWS = 8;

type Kind = "none" | "curated" | "pick";

interface Props {
  productId: string;
  kind: Kind;
  categoryId: string;
  count: number;
  categories: { id: string; name: string }[];
  /** Kuratiert: wählbare Artikel und geplante Monate */
  candidates: { variantId: string; title: string }[];
  months: {
    month: string;
    label: string;
    items: { variantId: string; quantity: number; title: string }[];
  }[];
  nextMonth: string;
}

function Message({ state }: { state: BoxState }) {
  if (state.error)
    return (
      <p role="alert" className="text-sm font-medium text-danger">
        {state.error}
      </p>
    );
  if (state.notice)
    return (
      <p role="status" className="text-sm text-success">
        {state.notice}
      </p>
    );
  return null;
}

export function BoxForm(props: Props) {
  const [kind, setKind] = useState<Kind>(props.kind);
  const [boxState, saveBox, savingBox] = useActionState(saveBoxAction, {});
  const [monthState, saveMonth, savingMonth] = useActionState(saveBoxMonthAction, {});
  const [month, setMonth] = useState(props.nextMonth);
  const planned = props.months.find((m) => m.month === month)?.items ?? [];

  return (
    <div className="space-y-6">
      <form action={saveBox} className="space-y-3">
        <input type="hidden" name="productId" value={props.productId} />
        <p className="text-sm text-muted">
          Eine Box hat ihren eigenen Preis; vom Lager gehen ihre Inhalte. Boxen gibt es nur im Abo.
        </p>
        <Field label="Art" htmlFor="box-kind">
          <select
            id="box-kind"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
            className={SELECT}
          >
            <option value="none">Keine Box</option>
            <option value="curated">Kuratiert – Inhalt je Monat planen</option>
            <option value="pick">Selbst zusammenstellen – Kunde wählt</option>
          </select>
        </Field>
        {kind === "pick" ? (
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <Field label="Auswahl aus Kategorie" htmlFor="box-category">
              <select
                id="box-category"
                name="categoryId"
                defaultValue={props.categoryId}
                className={SELECT}
              >
                <option value="">Bitte wählen</option>
                {props.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Anzahl" htmlFor="box-count">
              <Input
                id="box-count"
                name="count"
                inputMode="numeric"
                className="font-mono"
                defaultValue={String(props.count)}
              />
            </Field>
          </div>
        ) : null}
        <Message state={boxState} />
        <Button type="submit" variant="secondary" disabled={savingBox}>
          Box-Einstellung speichern
        </Button>
      </form>

      {props.kind === "curated" ? (
        <form action={saveMonth} className="space-y-3 border-t border-border pt-4">
          <input type="hidden" name="productId" value={props.productId} />
          <h3 className="text-sm font-medium">Inhalt je Liefermonat</h3>
          {props.months.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {props.months.map((m) => (
                <li key={m.month}>
                  <button
                    type="button"
                    onClick={() => setMonth(m.month)}
                    className="min-h-11 text-left hover:underline"
                  >
                    <span className="font-medium">{m.label}:</span>{" "}
                    <span className="text-muted">
                      {m.items.map((i) => `${i.quantity} × ${i.title}`).join(", ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Noch nichts geplant. Ohne Inhalt für den Monat ist die Box nicht bestellbar, und
              Lieferungen in dem Monat fallen aus.
            </p>
          )}
          <Field label="Monat" htmlFor="box-month">
            <Input
              id="box-month"
              type="month"
              name="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </Field>
          {/* Neu aufbauen, wenn der Monat wechselt – dann stehen dessen Inhalte drin */}
          <div key={month} className="space-y-2">
            {Array.from({ length: ROWS }, (_, i) => (
              <div key={i} className="grid grid-cols-[1fr_5rem] gap-2">
                <select
                  name={`variant${i}`}
                  aria-label={`Inhalt ${i + 1}`}
                  defaultValue={planned[i]?.variantId ?? ""}
                  className={SELECT}
                >
                  <option value="">–</option>
                  {props.candidates.map((c) => (
                    <option key={c.variantId} value={c.variantId}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <Input
                  name={`quantity${i}`}
                  aria-label={`Menge ${i + 1}`}
                  inputMode="numeric"
                  className="font-mono"
                  defaultValue={String(planned[i]?.quantity ?? 1)}
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">Alle Zeilen leer lassen entfernt den Monat.</p>
          <Message state={monthState} />
          <Button type="submit" variant="secondary" disabled={savingMonth}>
            Inhalt speichern
          </Button>
        </form>
      ) : null}
    </div>
  );
}
