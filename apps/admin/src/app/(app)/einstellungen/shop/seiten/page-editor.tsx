"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Redo2, Undo2 } from "lucide-react";
import type { Place, SectionInstance } from "@wawisys/db/sections";
import { Alert, Button, buttonClass } from "@wawisys/ui";
import {
  record,
  redo,
  setBlockSetting,
  setSectionSetting,
  undo,
  type History,
  type Sections,
  type Selection,
} from "@/lib/page-editor";
import { publishDraftAction } from "../actions";
import { revertPageAction, savePageAction, startEditorAction } from "./actions";
import { EditorDataProvider, type EditorData } from "./editor-data";
import { PreviewFrame } from "./preview-frame";
import { SectionTree } from "./section-tree";
import { SettingsPanel } from "./settings-panel";

/** Wartezeit nach der letzten Änderung, bevor der Entwurf gespeichert wird */
const SAVE_DELAY_MS = 700;

type Status = "laedt" | "bereit" | "ungespeichert" | "speichert" | "gespeichert" | "fehler";
const STATUS_TEXT: Record<Status, string> = {
  laedt: "Vorschau wird geladen …",
  bereit: "Entwurf – Besucher sehen das veröffentlichte Design.",
  ungespeichert: "Änderungen …",
  speichert: "Speichert …",
  gespeichert: "Im Entwurf gespeichert.",
  fehler: "Nicht gespeichert.",
};

/**
 * Seiten-Editor (Phase W): links Aufbau, Mitte Vorschau, rechts Einstellungen. Jede Änderung geht
 * nach kurzer Pause in den Entwurf (mit Konfliktprüfung), danach lädt die Vorschau neu.
 */
/** Was der Editor gestaltet: eine Vorlage oder eine Landingpage */
export interface EditorTarget {
  /** „home“, „header“ … oder die ID der Inhaltsseite */
  key: string;
  title: string;
  /** Pfad der Vorschau im Shop („“ = Startseite) */
  path: string;
  place: Place;
  /** Nur bei Landingpages */
  page: { id: string; draft: boolean } | null;
}

export function PageEditor({
  target,
  initial,
  picker,
  data,
}: {
  target: EditorTarget;
  initial: SectionInstance[];
  picker: ReactNode;
  data: EditorData;
}) {
  const [history, setHistory] = useState<History>({ past: [], present: initial, future: [] });
  const [selection, setSelection] = useState<Selection>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("laedt");
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [stamp, setStamp] = useState("");
  const [view, setView] = useState<"aufbau" | "vorschau">("aufbau");
  const latest = useRef(initial);
  const saving = useRef(false);
  const again = useRef(false);
  const blocked = useRef(false);
  const [conflict, setConflict] = useState(false);
  /** Zuletzt gespeicherter Stand – nur Abweichungen davon werden gespeichert */
  const savedRef = useRef(initial);
  /** Erst speichern, wenn der Stand des Entwurfs bekannt ist (startEditorAction) */
  const ready = useRef(false);
  const stampRef = useRef("");
  const sections = history.present;

  const targetId = target.key;
  const save = useCallback(async () => {
    if (blocked.current || !ready.current) return;
    if (saving.current) return void (again.current = true);
    saving.current = true;
    setStatus("speichert");
    // Solange speichern, bis der zuletzt gesendete Stand der aktuelle ist
    for (;;) {
      again.current = false;
      const sending = latest.current;
      const r = await savePageAction({
        target: targetId,
        sections: sending,
        stamp: stampRef.current,
      });
      if (!r.ok) {
        saving.current = false;
        blocked.current = Boolean(r.conflict);
        setConflict(blocked.current);
        setError(r.error);
        setStatus("fehler");
        return;
      }
      stampRef.current = r.stamp;
      savedRef.current = sending;
      setStamp(r.stamp);
      setError(null);
      setRefreshKey((k) => k + 1);
      if (!again.current && latest.current === sending) break;
    }
    saving.current = false;
    setStatus("gespeichert");
  }, [targetId]);

  useEffect(() => {
    void startEditorAction().then((r) => {
      if (!r.ok) return (setError(r.error), setStatus("fehler"));
      stampRef.current = r.stamp;
      ready.current = true;
      setStamp(r.stamp);
      setUrl(`${r.base}${target.path}?wws_editor=${r.token}`);
      setStatus("bereit");
      // Änderungen, die vor dem Laden gemacht wurden
      if (latest.current !== savedRef.current) void save();
    });
  }, [save, target.path]);

  useEffect(() => {
    latest.current = sections;
    if (sections === savedRef.current) return;
    setStatus("ungespeichert");
    const timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [sections, save]);

  const change = useCallback(
    (fn: (s: Sections) => Sections) => setHistory((h) => record(h, fn(h.present))),
    [],
  );

  // Strg/Cmd+Z – nicht in Eingabefeldern, dort gilt das Rückgängig des Browsers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if ((e.target as Element | null)?.closest("input, textarea, select")) return;
      e.preventDefault();
      setHistory((h) => (e.shiftKey ? redo(h) : undo(h)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onFrameSelect = useCallback((id: string) => setSelection({ section: id }), []);
  const selected = selection ? sections.find((s) => s.id === selection.section) : undefined;
  const busy = status === "ungespeichert" || status === "speichert";

  return (
    <EditorDataProvider value={data}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto font-display text-2xl font-semibold">Seiten gestalten</h1>
          <p className="w-full text-sm text-muted sm:order-first sm:w-auto" role="status">
            {STATUS_TEXT[status]}
          </p>
          <Button
            variant="ghost"
            aria-label="Rückgängig"
            disabled={history.past.length === 0}
            onClick={() => setHistory(undo)}
          >
            <Undo2 aria-hidden className="size-4" />
          </Button>
          <Button
            variant="ghost"
            aria-label="Wiederholen"
            disabled={history.future.length === 0}
            onClick={() => setHistory(redo)}
          >
            <Redo2 aria-hidden className="size-4" />
          </Button>
          <Link href="/einstellungen/shop" className={buttonClass("secondary")}>
            Design
          </Link>
          <form action={publishDraftAction}>
            <input type="hidden" name="draftStamp" value={stamp} />
            <Button type="submit" disabled={busy || !stamp || conflict}>
              Veröffentlichen
            </Button>
          </form>
        </div>
        {picker}
        {target.page?.draft ? (
          <Alert tone="info">
            Die Seite „{target.title}“ ist noch ein Entwurf – Besucher sehen sie erst, wenn du sie
            unter{" "}
            <Link href={`/inhalte/${target.page.id}`} className="underline">
              Inhalte
            </Link>{" "}
            veröffentlichst und das Design veröffentlicht ist.
          </Alert>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex gap-1 lg:hidden" role="group" aria-label="Ansicht">
          {(["aufbau", "vorschau"] as const).map((v) => (
            <Button
              key={v}
              variant={view === v ? "secondary" : "ghost"}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === "aufbau" ? "Aufbau" : "Vorschau"}
            </Button>
          ))}
        </div>
        <div data-wide className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)_20rem]">
          <div
            className={`${view === "aufbau" ? "" : "hidden"} lg:block ${selected ? "max-lg:hidden" : ""}`}
          >
            <SectionTree
              title={target.title}
              place={target.place}
              sections={sections}
              selection={selection}
              onSelect={setSelection}
              change={change}
            />
          </div>
          <div className={`${view === "vorschau" ? "" : "hidden"} lg:block`}>
            {url ? (
              <PreviewFrame
                url={url}
                refreshKey={refreshKey}
                highlight={selection?.section ?? null}
                onSelect={onFrameSelect}
              />
            ) : null}
          </div>
          <div className={`${view === "aufbau" && selected ? "" : "hidden"} lg:block`}>
            {selected ? (
              <SettingsPanel
                section={selected}
                blockId={selection?.block}
                onSection={(key, value) =>
                  change((s) => setSectionSetting(s, selected.id, key, value))
                }
                onBlock={(blockId, key, value) =>
                  change((s) => setBlockSetting(s, selected.id, blockId, key, value))
                }
                onClose={() => setSelection(null)}
              />
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted">
                  Abschnitt im Aufbau oder in der Vorschau anklicken.
                </p>
                {target.page ? (
                  <form action={revertPageAction.bind(null, target.page.id)}>
                    <Button type="submit" variant="ghost" disabled={busy}>
                      Wieder als Textseite zeigen
                    </Button>
                  </form>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </EditorDataProvider>
  );
}
