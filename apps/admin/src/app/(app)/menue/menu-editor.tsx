"use client";

import { useActionState, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { LEGAL_PAGES } from "@wawisys/db/legal";
import {
  isLocked,
  MENU_KIND_LABELS,
  MENU_LIMITS,
  type LegalKey,
  type MenuItem,
  type MenuKind,
  type MenuLocation,
} from "@wawisys/db/menu";
import { Alert, Badge, Button, Card, Field, Input } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { resetMenuAction, saveMenuAction, type MenuState } from "./actions";

/*
 * Menü-Editor (Phase N, N2). Intern eine flache Liste mit Ebene 0/1 – so lassen sich Einträge mit
 * Knöpfen verschieben und einrücken (auf dem Handy und mit der Tastatur bedienbar). Gespeichert wird
 * der Baum.
 */

export interface MenuTarget {
  kind: "category" | "page" | "post";
  id: string;
  name: string;
  /** Warum der Shop den Eintrag gerade nicht zeigt; null = sichtbar */
  hidden: string | null;
}

interface Row {
  item: Omit<MenuItem, "children">;
  depth: 0 | 1;
}

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";

const ICON_BUTTON =
  "inline-flex size-11 items-center justify-center rounded-control text-muted hover:bg-bg hover:text-text disabled:opacity-30";

function flatten(items: MenuItem[]): Row[] {
  return items.flatMap(({ children, ...item }) => [
    { item, depth: 0 as const },
    // Untermenüs gehen nur eine Ebene tief – tiefere Einträge gibt es nicht
    ...(children ?? []).map(({ id, kind, ref, label, href }) => ({
      item: { id, kind, ref, label, href },
      depth: 1 as const,
    })),
  ]);
}

function tree(rows: Row[]): MenuItem[] {
  const out: MenuItem[] = [];
  for (const row of rows) {
    const parent = out.at(-1);
    if (row.depth === 1 && parent) (parent.children ??= []).push({ ...row.item });
    else out.push({ ...row.item });
  }
  return out;
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export function MenuEditor({
  location,
  initial,
  custom,
  targets,
  subscriptions,
  reviews,
}: {
  location: MenuLocation;
  initial: MenuItem[];
  /** Gespeichertes Menü (sonst Standard) */
  custom: boolean;
  targets: MenuTarget[];
  /** Shop hat Abos – sonst sind Kündigung und Mein Abo im Shop ausgeblendet */
  subscriptions: boolean;
  /** Bewertungen an – sonst ist „Alle Bewertungen“ im Shop ausgeblendet */
  reviews: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => flatten(initial));
  const [editing, setEditing] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [state, save, saving] = useActionState<MenuState, FormData>(async (prev, form) => {
    const result = await saveMenuAction(prev, form);
    if (!result.error) setDirty(false);
    return result;
  }, {});
  const header = location === "header";
  const byId = useMemo(() => new Map(targets.map((t) => [`${t.kind}:${t.id}`, t])), [targets]);

  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };
  const update = (index: number, patch: Partial<Row["item"]>) =>
    change(rows.map((r, i) => (i === index ? { ...r, item: { ...r.item, ...patch } } : r)));

  /** Verschieben: ein Eintrag der obersten Ebene nimmt sein Untermenü mit */
  function move(index: number, dir: -1 | 1) {
    const block = (start: number) => {
      let end = start + 1;
      if (rows[start]!.depth === 0) while (rows[end]?.depth === 1) end++;
      return end;
    };
    const row = rows[index]!;
    if (row.depth === 1) {
      const target = index + dir;
      if (rows[target]?.depth !== 1) return;
      const next = [...rows];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return change(next);
    }
    const end = block(index);
    const moving = rows.slice(index, end);
    const rest = [...rows.slice(0, index), ...rows.slice(end)];
    // Ziel: vor den vorigen bzw. hinter den nächsten Block der obersten Ebene
    let at: number;
    if (dir === -1) {
      at = index - 1;
      while (at > 0 && rest[at]?.depth === 1) at--;
      if (at < 0) return;
    } else {
      if (end >= rows.length) return;
      at = index;
      let after = at + 1;
      while (rest[after]?.depth === 1) after++;
      at = after;
    }
    change([...rest.slice(0, at), ...moving, ...rest.slice(at)]);
  }

  const canIndent = (index: number) =>
    header && rows[index]!.depth === 0 && index > 0 && rows[index + 1]?.depth !== 1;

  function remove(index: number) {
    const row = rows[index]!;
    // Mit einem Eintrag der obersten Ebene rückt sein Untermenü hoch
    const next = rows.filter((_, i) => i !== index);
    if (row.depth === 0)
      for (let i = index; next[i]?.depth === 1; i++) next[i] = { ...next[i]!, depth: 0 };
    change(next);
  }

  function name(item: Row["item"]): { title: string; hidden: string | null } {
    const own = item.label?.trim();
    if (item.kind === "category" || item.kind === "page" || item.kind === "post") {
      const target = byId.get(`${item.kind}:${item.ref}`);
      if (!target) return { title: own || "(gelöscht)", hidden: "Ziel gelöscht" };
      return { title: own || target.name, hidden: target.hidden };
    }
    if (item.kind === "link") return { title: own || "(ohne Beschriftung)", hidden: null };
    if (item.kind === "legal")
      return { title: LEGAL_PAGES[item.ref as LegalKey]?.title ?? "Rechtsseite", hidden: null };
    if (item.kind === "withdraw") return { title: "Vertrag widerrufen", hidden: null };
    const noSubscriptions = subscriptions ? null : "erst, wenn der Shop Abos hat";
    if (item.kind === "cancel") return { title: "Verträge hier kündigen", hidden: noSubscriptions };
    if (item.kind === "account") return { title: own || "Mein Abo", hidden: noSubscriptions };
    if (item.kind === "reviews")
      return {
        title: own || "Alle Bewertungen",
        hidden: reviews ? null : "erst, wenn Bewertungen eingeschaltet sind",
      };
    return { title: own || MENU_KIND_LABELS[item.kind], hidden: null };
  }

  /** Hauptpunkt über einem Eintrag im Untermenü */
  function parentTitle(index: number): string {
    let i = index;
    while (i > 0 && rows[i]!.depth === 1) i--;
    return `„${name(rows[i]!.item).title}“`;
  }

  const topCount = rows.filter((r) => r.depth === 0).length;
  const limit = MENU_LIMITS[location].items;
  const childLimit = MENU_LIMITS[location].children;

  // Position wie im Shop: 1, 1.1, 1.2, 2 … – damit klar ist, wo ein Eintrag steht
  const numbers: string[] = [];
  const childCounts = new Map<number, number>();
  {
    let top = 0;
    let child = 0;
    let parent = -1;
    rows.forEach((row, i) => {
      if (row.depth === 0) {
        top++;
        child = 0;
        parent = i;
        numbers.push(String(top));
      } else {
        child++;
        childCounts.set(parent, child);
        numbers.push(`${top}.${child}`);
      }
    });
  }
  const parents = rows.flatMap((row, i) =>
    header && row.depth === 0
      ? [
          {
            id: row.item.id,
            title: `${numbers[i]} ${name(row.item).title}`,
            full: (childCounts.get(i) ?? 0) >= childLimit,
          },
        ]
      : [],
  );

  /** Neuen Eintrag oben anhängen oder ans Ende des Untermenüs eines Eintrags */
  function add(item: Row["item"], parentId: string | null) {
    const at = parentId ? rows.findIndex((r) => r.item.id === parentId) : -1;
    if (at < 0) return change([...rows, { item, depth: 0 }]);
    let end = at + 1;
    while (rows[end]?.depth === 1) end++;
    change([...rows.slice(0, end), { item, depth: 1 }, ...rows.slice(end)]);
  }

  return (
    <div className="space-y-4">
      {!custom ? (
        <Alert>
          Das ist das Standardmenü, wie dein Shop es gerade zeigt. Sobald du speicherst, gilt dein
          eigenes.
        </Alert>
      ) : null}

      <Card className="p-0 sm:p-0">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted">Noch keine Einträge.</p>
        ) : (
          <ol className="divide-y divide-border">
            {rows.map((row, index) => {
              const { title, hidden } = name(row.item);
              const open = editing === row.item.id;
              return (
                <li
                  key={row.item.id}
                  className={
                    row.depth === 1
                      ? // Untermenü: eingerückt, mit Linie zum Hauptpunkt und eigenem Hintergrund
                        "ml-6 border-l-4 border-brand/40 bg-bg sm:ml-10"
                      : ""
                  }
                >
                  <div className="flex flex-wrap items-center gap-1 px-2 py-1 sm:px-4">
                    <span
                      aria-hidden
                      className={`w-8 shrink-0 text-right font-mono text-xs ${row.depth === 1 ? "text-muted" : "font-medium text-text"}`}
                    >
                      {numbers[index]}
                    </span>
                    <div className="min-w-0 flex-1 py-1">
                      <span
                        className={`block truncate ${row.depth === 1 ? "text-sm" : "font-medium"}`}
                      >
                        {title}
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        {row.depth === 1 ? `Untermenü von ${parentTitle(index)} · ` : ""}
                        {row.depth === 0 && childCounts.get(index) ? (
                          <Badge tone="brand">
                            Untermenü mit {childCounts.get(index)}{" "}
                            {childCounts.get(index) === 1 ? "Eintrag" : "Einträgen"}
                          </Badge>
                        ) : null}
                        {isLocked(row.item) ? "Pflicht · " : ""}
                        {MENU_KIND_LABELS[row.item.kind]}
                        {row.item.kind === "link" ? ` · ${row.item.href ?? ""}` : ""}
                        {hidden ? <Badge tone="warning">nicht sichtbar: {hidden}</Badge> : null}
                      </span>
                    </div>
                    <div className="flex items-center">
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        onClick={() => move(index, -1)}
                        aria-label={`${title} nach oben`}
                      >
                        <ArrowUp aria-hidden className="size-4" />
                      </button>
                      <button
                        type="button"
                        className={ICON_BUTTON}
                        onClick={() => move(index, 1)}
                        aria-label={`${title} nach unten`}
                      >
                        <ArrowDown aria-hidden className="size-4" />
                      </button>
                      {header ? (
                        row.depth === 0 ? (
                          <button
                            type="button"
                            className={ICON_BUTTON}
                            disabled={!canIndent(index)}
                            onClick={() =>
                              change(rows.map((r, i) => (i === index ? { ...r, depth: 1 } : r)))
                            }
                            aria-label={`${title} ins Untermenü des Eintrags darüber`}
                          >
                            <ChevronRight aria-hidden className="size-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={ICON_BUTTON}
                            onClick={() => {
                              // Herausrücken: ans Ende des Untermenüs, dann eine Ebene hoch
                              const next = [...rows];
                              const [moved] = next.splice(index, 1);
                              let at = index;
                              while (next[at]?.depth === 1) at++;
                              next.splice(at, 0, { ...moved!, depth: 0 });
                              change(next);
                            }}
                            aria-label={`${title} aus dem Untermenü herausnehmen`}
                          >
                            <ChevronLeft aria-hidden className="size-4" />
                          </button>
                        )
                      ) : null}
                      {isLocked(row.item) ? (
                        // Gesetzlich vorgeschrieben: fester Wortlaut, bleibt im Menü
                        <span
                          className="inline-flex h-11 w-[5.5rem] items-center justify-center text-muted"
                          title="Pflichteintrag – fester Wortlaut, nicht entfernbar"
                        >
                          <Lock aria-hidden className="size-4" />
                          <span className="sr-only">Pflichteintrag, nicht entfernbar</span>
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={ICON_BUTTON}
                            aria-expanded={open}
                            onClick={() => setEditing(open ? null : row.item.id)}
                            aria-label={`${title} bearbeiten`}
                          >
                            <Pencil aria-hidden className="size-4" />
                          </button>
                          <button
                            type="button"
                            className={ICON_BUTTON}
                            onClick={() => remove(index)}
                            aria-label={`${title} entfernen`}
                          >
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {open ? (
                    <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
                      <Field
                        label="Beschriftung"
                        htmlFor={`label-${row.item.id}`}
                        hint={row.item.kind === "link" ? undefined : "Leer = Name bzw. Titel"}
                      >
                        <Input
                          id={`label-${row.item.id}`}
                          value={row.item.label ?? ""}
                          maxLength={MENU_LIMITS.label}
                          onChange={(e) => update(index, { label: e.target.value })}
                        />
                      </Field>
                      {row.item.kind === "link" ? (
                        <Field
                          label="Adresse"
                          htmlFor={`href-${row.item.id}`}
                          hint="https://…, mailto:… oder /pfad im Shop"
                        >
                          <Input
                            id={`href-${row.item.id}`}
                            value={row.item.href ?? ""}
                            inputMode="url"
                            onChange={(e) => update(index, { href: e.target.value })}
                          />
                        </Field>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <AddItem
        kinds={ADD_KINDS[location].filter(
          (k) => k !== "account" || !rows.some((r) => r.item.kind === "account"),
        )}
        targets={targets}
        parents={parents}
        topFull={topCount >= limit}
        limit={limit}
        childLimit={childLimit}
        onAdd={(item, parentId) => {
          add(item, parentId);
          if (item.kind === "link") setEditing(item.id);
        }}
      />

      <form action={save} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="location" value={location} />
        <input type="hidden" name="items" value={JSON.stringify(tree(rows))} />
        <Button type="submit" disabled={saving}>
          {saving ? "Speichert …" : "Menü speichern"}
        </Button>
        {dirty ? <span className="text-sm text-muted">Nicht gespeicherte Änderungen</span> : null}
      </form>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message && !dirty ? <Alert tone="success">{state.message}</Alert> : null}

      {custom ? (
        <form action={resetMenuAction}>
          <input type="hidden" name="location" value={location} />
          <ConfirmButton
            variant="ghost"
            question="Zum Standardmenü zurück? Dein eigenes Menü für diesen Bereich wird gelöscht."
          >
            Standardmenü wiederherstellen
          </ConfirmButton>
        </form>
      ) : null}
    </div>
  );
}

/** Was sich je Ort hinzufügen lässt (Pflichteinträge sind immer schon da) */
const ADD_KINDS: Record<MenuLocation, MenuKind[]> = {
  header: ["category", "page", "post", "blog", "all", "reviews", "link"],
  footer: ["page", "post", "blog", "category", "all", "reviews", "link"],
  footer2: ["account", "page", "link"],
};

function AddItem({
  kinds,
  targets,
  parents,
  topFull,
  limit,
  childLimit,
  onAdd,
}: {
  kinds: MenuKind[];
  targets: MenuTarget[];
  /** Hauptpunkte, in deren Untermenü sich einfügen lässt (nur Kopfzeile) */
  parents: { id: string; title: string; full: boolean }[];
  topFull: boolean;
  limit: number;
  childLimit: number;
  onAdd: (item: Row["item"], parentId: string | null) => void;
}) {
  const [place, setPlace] = useState("");
  const parent = parents.find((p) => p.id === place) ?? null;
  const disabled = parent ? parent.full : topFull;
  const [chosen, setKind] = useState<MenuKind>(kinds[0]!);
  const kind = kinds.includes(chosen) ? chosen : kinds[0]!;
  const options = targets.filter((t) => t.kind === kind);
  const [ref, setRef] = useState("");
  const needsTarget = kind === "category" || kind === "page" || kind === "post";
  const selected = needsTarget ? (options.find((o) => o.id === ref) ?? options[0]) : undefined;

  return (
    <Card className="space-y-3">
      <h2 className="font-medium">Eintrag hinzufügen</h2>
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
        {parents.length > 0 ? (
          <Field label="Einfügen in" htmlFor="add-place" className="sm:col-span-3">
            <select
              id="add-place"
              value={parent?.id ?? ""}
              onChange={(e) => setPlace(e.target.value)}
              className={SELECT}
            >
              <option value="">Oberste Ebene (am Ende)</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  Untermenü von {p.title}
                  {p.full ? " (voll)" : ""}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Art" htmlFor="add-kind">
          <select
            id="add-kind"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as MenuKind);
              setRef("");
            }}
            className={SELECT}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {MENU_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        {needsTarget ? (
          <Field label={MENU_KIND_LABELS[kind]} htmlFor="add-ref">
            {options.length > 0 ? (
              <select
                id="add-ref"
                value={selected?.id ?? ""}
                onChange={(e) => setRef(e.target.value)}
                className={SELECT}
              >
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.hidden ? ` (${o.hidden})` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <p id="add-ref" className="flex min-h-11 items-center text-sm text-muted">
                Noch keine vorhanden.
              </p>
            )}
          </Field>
        ) : (
          <p className="text-sm text-muted sm:pb-3">
            {kind === "link"
              ? "Beschriftung und Adresse trägst du danach am Eintrag ein."
              : kind === "blog"
                ? "Erscheint im Shop, sobald ein Beitrag online ist."
                : kind === "account"
                  ? "Kundenkonto für Abos – erscheint, sobald der Shop Abos hat."
                  : kind === "reviews"
                    ? "Alle Artikel- und Shopbewertungen auf einer Seite – erscheint, sobald Bewertungen an sind."
                    : "Alle Artikel des Shops auf einer Seite."}
          </p>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={disabled || (needsTarget && !selected)}
          onClick={() =>
            onAdd(
              {
                id: newId(),
                kind,
                ...(needsTarget && selected ? { ref: selected.id } : {}),
              },
              parent?.id ?? null,
            )
          }
        >
          <Plus aria-hidden className="size-4" />
          Hinzufügen
        </Button>
      </div>
      {disabled ? (
        <p className="text-sm text-muted">
          {parent
            ? `Höchstens ${childLimit} Einträge im Untermenü.`
            : `Höchstens ${limit} Einträge auf der obersten Ebene.`}
        </p>
      ) : null}
    </Card>
  );
}
