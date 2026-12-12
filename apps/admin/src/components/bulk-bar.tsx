"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Button } from "@wawisys/ui";

/*
 * Sammel-Aktionen für lange Listen (Seiten, Artikel). Die Häkchen stehen in den Zeilen
 * (<BulkCheckbox>) und gehören per form-Attribut zu diesem Formular, damit Zeilen Links bleiben
 * können. Die Leiste zählt die Auswahl und schickt sie mit der gewählten Aktion (intent).
 */

export interface BulkState {
  error?: string;
  notice?: string;
}

export interface BulkAction {
  intent: string;
  label: string;
  variant?: "primary" | "secondary";
  /** Ohne Auswahl nutzbar (z. B. „alle Treffer“) */
  withoutSelection?: boolean;
  /** Rückfrage vor dem Absenden; {n} = Zahl der ausgewählten */
  confirm?: string;
}

function boxes(formId: string, group?: string): HTMLInputElement[] {
  const all = Array.from(
    document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${formId}"]`),
  ).filter((b) => b.name === "id");
  return group ? all.filter((b) => b.dataset.group === group) : all;
}

export function BulkBar({
  formId,
  action,
  actions,
  selectAll,
  hidden,
  children,
}: {
  formId: string;
  action: (state: BulkState, form: FormData) => Promise<BulkState>;
  actions: BulkAction[];
  /** Knöpfe zum Auswählen, z. B. „Alle Entwürfe“ (group = data-group der Häkchen) */
  selectAll: { label: string; group?: string }[];
  /** Zusätzliche Felder, z. B. der aktuelle Filter */
  hidden?: Record<string, string>;
  children?: ReactNode;
}) {
  const [count, setCount] = useState(0);
  // Nach dem Absenden ist die Liste neu geladen: Auswahl zurücksetzen
  const [state, formAction, pending] = useActionState(
    async (prev: BulkState, form: FormData) => {
      const result = await action(prev, form);
      for (const b of boxes(formId)) b.checked = false;
      setCount(0);
      return result;
    },
    {},
  );

  useEffect(() => {
    const update = () => setCount(boxes(formId).filter((b) => b.checked).length);
    update();
    document.addEventListener("change", update);
    return () => document.removeEventListener("change", update);
  }, [formId]);

  const choose = (group?: string) => {
    const list = boxes(formId, group);
    const on = !list.every((b) => b.checked);
    for (const b of list) b.checked = on;
    setCount(boxes(formId).filter((b) => b.checked).length);
  };

  return (
    <form
      id={formId}
      action={formAction}
      className="space-y-2 rounded-card border border-border bg-surface p-3"
    >
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm" aria-live="polite">
          {count === 0 ? "Nichts ausgewählt" : `${count} ausgewählt`}
        </span>
        {selectAll.map((s) => (
          <Button key={s.label} type="button" variant="secondary" onClick={() => choose(s.group)}>
            {s.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button
            key={a.intent}
            type="submit"
            name="intent"
            value={a.intent}
            variant={a.variant ?? "secondary"}
            disabled={pending || (!a.withoutSelection && count === 0)}
            onClick={(event) => {
              if (a.confirm && !window.confirm(a.confirm.replace("{n}", String(count))))
                event.preventDefault();
            }}
          >
            {a.label}
          </Button>
        ))}
      </div>
      {children}
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : state.notice ? (
        <p role="status" className="text-sm text-brand">
          {state.notice}
        </p>
      ) : null}
    </form>
  );
}

/** Häkchen in einer Zeile; 44 px Fläche zum Tippen */
export function BulkCheckbox({
  formId,
  value,
  label,
  group,
}: {
  formId: string;
  value: string;
  label: string;
  group?: string;
}) {
  return (
    <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        name="id"
        value={value}
        form={formId}
        data-group={group}
        aria-label={label}
        className="size-5 accent-brand"
      />
    </label>
  );
}
