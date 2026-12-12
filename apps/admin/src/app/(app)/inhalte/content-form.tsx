"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import type { ContentPage } from "@wawisys/db";
import { ConfirmButton } from "@/components/confirm-button";
import {
  deleteContentAction,
  saveContentAction,
  uploadContentImageAction,
  type ContentState,
} from "./actions";

/* Seite oder Blogbeitrag bearbeiten (U3) – Text im geprüften Format, kein HTML */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-base";

const HELP = [
  ["# Überschrift", "## Zwischenüberschrift"],
  ["**fett**", "[Linktext](https://… oder /ueber-uns)"],
  ["- Punkt", "1. Schritt"],
  ["@youtube(Video-ID)", "@vimeo(Video-ID)"],
  ["@maps(Adresse)", "Bild: Knopf „Bild hochladen“"],
];

export function ContentForm({
  page,
  notice,
  initialKind = "page",
}: {
  page: ContentPage | null;
  notice?: string;
  /** Neu angelegt über „Seite anlegen“ bzw. „Beitrag erstellen“ */
  initialKind?: "page" | "post";
}) {
  const [state, save, saving] = useActionState<ContentState, FormData>(saveContentAction, {});
  const [upload, uploadAction, uploading] = useActionState<ContentState, FormData>(
    uploadContentImageAction,
    {},
  );
  const [kind, setKind] = useState(page?.kind ?? initialKind);
  const [body, setBody] = useState(page?.body ?? "");
  const added = useRef<string | null>(null);
  // Hochgeladenes Bild als eigene Zeile anhängen (einmal je Upload)
  useEffect(() => {
    if (upload.snippet && added.current !== upload.snippet) {
      added.current = upload.snippet;
      setBody((b) => `${b.trimEnd()}\n\n${upload.snippet}\n`);
    }
  }, [upload.snippet]);

  return (
    <div className="space-y-6">
      {page?.note ? <Alert tone="info">{page.note}</Alert> : null}
      <form action={save} className="space-y-4">
        {page ? <input type="hidden" name="id" value={page.id} /> : null}
        <Card className="space-y-4">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="sr-only">Art</legend>
            {(
              [
                ["page", "Seite (z. B. Über uns, FAQ)"],
                ["post", "Blogbeitrag"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="kind"
                  value={value}
                  checked={kind === value}
                  onChange={() => setKind(value)}
                  className="size-5 accent-brand"
                />
                {label}
              </label>
            ))}
          </fieldset>
          <Field label="Titel" htmlFor="title">
            <Input
              id="title"
              name="title"
              defaultValue={page?.title ?? ""}
              maxLength={120}
              required
            />
          </Field>
          <Field
            label="Adresse (optional)"
            htmlFor="slug"
            hint={
              kind === "post"
                ? "Leer = aus dem Titel. Im Shop unter /blog/…"
                : "Leer = aus dem Titel. Im Shop direkt hinter der Domain, z. B. /ueber-uns"
            }
          >
            <Input id="slug" name="slug" defaultValue={page?.slug ?? ""} maxLength={80} />
          </Field>
          <Field label="Text" htmlFor="body">
            <Textarea
              id="body"
              name="body"
              rows={16}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="font-mono text-sm"
            />
          </Field>
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer py-2 font-medium">
              So formatierst du
            </summary>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {HELP.flat().map((h) => (
                <dd key={h} className="font-mono text-xs text-muted">
                  {h}
                </dd>
              ))}
            </dl>
            <p className="mt-2 text-muted">
              Leerzeile = neuer Absatz. Videos und Karten laden erst nach einem Klick des Besuchers.
            </p>
          </details>
          <Field
            label="Kurzbeschreibung (optional)"
            htmlFor="excerpt"
            hint="Für Übersicht und Suchmaschinen; leer = Anfang des Textes."
          >
            <Textarea
              id="excerpt"
              name="excerpt"
              rows={2}
              maxLength={300}
              defaultValue={page?.excerpt ?? ""}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status" htmlFor="status" hint="Verlinkt wird im Shop über „Menü“.">
              <select
                id="status"
                name="status"
                defaultValue={page?.status ?? "draft"}
                className={SELECT}
              >
                <option value="draft">Entwurf (nur hier sichtbar)</option>
                <option value="published">Veröffentlicht</option>
              </select>
            </Field>
          </div>
          {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
          {state.notice || notice ? <Alert tone="success">{state.notice ?? notice}</Alert> : null}
          <Button type="submit" disabled={saving}>
            {saving ? "Speichert …" : "Speichern"}
          </Button>
        </Card>
      </form>

      <Card className="space-y-3">
        <h2 className="font-medium">Bild hochladen</h2>
        <form action={uploadAction} className="space-y-3">
          <Field label="Bild (JPG, PNG, WebP, höchstens 3 MB)" htmlFor="image">
            <input
              id="image"
              name="image"
              type="file"
              accept="image/*"
              required
              className="block min-h-11 w-full text-sm"
            />
          </Field>
          <Field label="Bildbeschreibung (für Screenreader)" htmlFor="alt">
            <Input id="alt" name="alt" maxLength={120} />
          </Field>
          {upload.error ? <Alert tone="danger">{upload.error}</Alert> : null}
          {upload.notice ? <Alert tone="success">{upload.notice} Danach speichern.</Alert> : null}
          <Button type="submit" variant="secondary" disabled={uploading}>
            {uploading ? "Lädt hoch …" : "Bild hochladen"}
          </Button>
        </form>
      </Card>

      {page ? (
        <form action={deleteContentAction}>
          <input type="hidden" name="id" value={page.id} />
          <ConfirmButton
            variant="ghost"
            className="text-danger"
            question={`„${page.title}“ löschen?`}
          >
            Löschen
          </ConfirmButton>
        </form>
      ) : null}
    </div>
  );
}
