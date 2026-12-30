"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  FRAME_LIMITS,
  TOPBAR_COLOR_START,
  TOPBAR_ICONS,
  type Topbar,
  type TopbarIcon,
  type TopbarItem,
} from "@wawisys/db/frame";
import { Alert, Button, Card, Field, Input } from "@wawisys/ui";
import type { MenuState } from "./actions";
import { saveTopbarAction } from "./frame-actions";

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";
const ICON_BUTTON =
  "inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-bg hover:text-text disabled:opacity-30";

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-brand"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-sm text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

/** Top-Leiste (Q8): Hinweise mit Icon und Link, stehend oder als Laufschrift */
export function TopbarEditor({ initial }: { initial: Topbar }) {
  const [topbar, setTopbar] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [state, save, saving] = useActionState<MenuState, FormData>(async (prev, form) => {
    const result = await saveTopbarAction(prev, form);
    if (!result.error) setDirty(false);
    return result;
  }, {});
  const change = (patch: Partial<Topbar>) => {
    setTopbar((t) => ({ ...t, ...patch }));
    setDirty(true);
  };
  const { items } = topbar;
  const update = (index: number, patch: Partial<TopbarItem>) =>
    change({ items: items.map((x, i) => (i === index ? { ...x, ...patch } : x)) });
  const move = (index: number, dir: -1 | 1) => {
    const next = [...items];
    [next[index], next[index + dir]] = [next[index + dir]!, next[index]!];
    change({ items: next });
  };

  return (
    <form action={save} className="space-y-4">
      <input type="hidden" name="daten" value={JSON.stringify(topbar)} />
      <Card className="space-y-3">
        <Toggle
          label="Top-Leiste anzeigen"
          hint="Schmale Leiste ganz oben auf jeder Seite des Shops"
          checked={topbar.enabled}
          onChange={(enabled) => change({ enabled })}
        />
        <Toggle
          label="Als Laufschrift"
          hint="Steht still, wenn Besucher weniger Bewegung eingestellt haben"
          checked={topbar.moving}
          onChange={(moving) => change({ moving })}
        />
        <Toggle
          label="Eigene Hintergrundfarbe"
          hint="Aus = Hauptfarbe des Shops. Die Schrift wird automatisch hell oder dunkel."
          checked={topbar.background !== null}
          onChange={(on) => change({ background: on ? TOPBAR_COLOR_START : null })}
        />
        {topbar.background !== null ? (
          <Field label="Hintergrundfarbe" htmlFor="topbar-farbe">
            <input
              id="topbar-farbe"
              type="color"
              value={topbar.background}
              onChange={(e) => change({ background: e.target.value })}
              className="h-11 w-16 cursor-pointer rounded-control border border-border bg-surface"
            />
          </Field>
        ) : null}
      </Card>

      {items.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            Noch keine Hinweise. Zum Beispiel: Lieferwagen „Versand in 2–4 Werktagen“.
          </p>
        </Card>
      ) : (
        <ol className="space-y-4">
          {items.map((item, i) => (
            <li key={i}>
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-medium">Hinweis {i + 1}</h2>
                  <div className="flex">
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      aria-label={`Hinweis ${i + 1} nach oben`}
                    >
                      <ArrowUp aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      disabled={i === items.length - 1}
                      onClick={() => move(i, 1)}
                      aria-label={`Hinweis ${i + 1} nach unten`}
                    >
                      <ArrowDown aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      onClick={() => change({ items: items.filter((_, n) => n !== i) })}
                      aria-label={`Hinweis ${i + 1} entfernen`}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                  <Field label="Icon" htmlFor={`icon-${i}`}>
                    <select
                      id={`icon-${i}`}
                      className={SELECT}
                      value={item.icon}
                      onChange={(e) => update(i, { icon: e.target.value as TopbarIcon })}
                    >
                      {Object.entries(TOPBAR_ICONS).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Text" htmlFor={`text-${i}`}>
                    <Input
                      id={`text-${i}`}
                      value={item.text}
                      maxLength={FRAME_LIMITS.topbarText}
                      onChange={(e) => update(i, { text: e.target.value })}
                    />
                  </Field>
                </div>
                <Field
                  label="Link (optional)"
                  htmlFor={`link-${i}`}
                  hint="z. B. /versand oder https://…"
                >
                  <Input
                    id={`link-${i}`}
                    value={item.href}
                    maxLength={FRAME_LIMITS.href}
                    onChange={(e) => update(i, { href: e.target.value })}
                  />
                </Field>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={items.length >= FRAME_LIMITS.topbarItems}
        onClick={() => change({ items: [...items, { icon: "", text: "", href: "" }] })}
      >
        <Plus aria-hidden className="size-4" />
        Hinweis hinzufügen
      </Button>
      <SaveBar state={state} dirty={dirty} saving={saving} label="Top-Leiste speichern" />
    </form>
  );
}

export function SaveBar({
  state,
  dirty,
  saving,
  label,
}: {
  state: MenuState;
  dirty: boolean;
  saving: boolean;
  label: string;
}) {
  return (
    <div className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message && !dirty ? <Alert tone="success">{state.message}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving || !dirty}>
          {saving ? "Speichert …" : label}
        </Button>
        {dirty ? <span className="text-sm text-muted">Nicht gespeicherte Änderungen</span> : null}
      </div>
    </div>
  );
}
