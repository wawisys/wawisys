"use client";

import { useActionState, useState } from "react";
import { CATEGORY_INTRO_MAX, CATEGORY_TEXT_MAX } from "@wawisys/db/catalog";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import { saveCategoryAction, type CategoryState } from "./actions";

/* Kategorie bearbeiten (Sprint Q11): Name, kurze Einleitung, ausführlicher Text */

const HELP = [
  ["# Zwischenüberschrift (H2)", "## kleinere Überschrift (H3)"],
  ["**fett**", "[Linktext](/produkt/… oder https://…)"],
  ["- Punkt", "1. Schritt"],
];

export function CategoryForm({
  id,
  name,
  intro,
  description,
}: {
  id: string;
  name: string;
  intro: string;
  description: string;
}) {
  const [state, save, saving] = useActionState<CategoryState, FormData>(saveCategoryAction, {});
  const [introText, setIntro] = useState(intro);
  return (
    <form action={save} className="space-y-4" data-kategorie-form="">
      <input type="hidden" name="id" value={id} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.saved ? <Alert tone="success">Gespeichert.</Alert> : null}
      <Card className="space-y-4">
        <Field label="Name" htmlFor="name" hint="Steht im Shop als Überschrift (H1).">
          <Input id="name" name="name" defaultValue={name} minLength={2} maxLength={80} required />
        </Field>
        <Field
          label="Einleitung (oben)"
          htmlFor="intro"
          hint={`Ein bis zwei Sätze unter der Überschrift, nur auf Seite 1 · ${introText.length}/${CATEGORY_INTRO_MAX} Zeichen. Leer = keine. Ohne eigene Meta-Beschreibung nimmt Google diesen Text.`}
        >
          <Textarea
            id="intro"
            name="intro"
            rows={3}
            value={introText}
            onChange={(e) => setIntro(e.target.value)}
            maxLength={CATEGORY_INTRO_MAX}
          />
        </Field>
        <Field
          label="Text (unter den Artikeln)"
          htmlFor="description"
          hint="Ausführlicher Text vor den häufigen Fragen, nur auf Seite 1. Zwischenüberschriften helfen Kunden und Google."
        >
          <Textarea
            id="description"
            name="description"
            rows={14}
            defaultValue={description}
            maxLength={CATEGORY_TEXT_MAX}
            className="font-mono text-sm"
          />
        </Field>
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-medium">So formatierst du</summary>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {HELP.flat().map((h) => (
              <dd key={h} className="font-mono text-xs text-muted">
                {h}
              </dd>
            ))}
          </dl>
          <p className="mt-2 text-muted">Leerzeile = neuer Absatz. HTML wird nicht übernommen.</p>
        </details>
        <Button type="submit" disabled={saving}>
          {saving ? "Speichert …" : "Speichern"}
        </Button>
      </Card>
    </form>
  );
}
